import crypto from 'node:crypto'
import type { AICapability, AIRequestStatus } from '@prisma/client'
import { logAIUsage, logAppEvent, redactSensitiveText } from './logger.js'

export const OPENROUTER_DEFAULT_PRIORITY_MODELS = [
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
] as const

export const OPENROUTER_DEFAULT_VISION_MODELS = [
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
] as const

const OPENROUTER_BASE_URL = (process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(/\/+$/, '')
const OPENROUTER_CHAT_URL = `${OPENROUTER_BASE_URL}/chat/completions`
const OPENROUTER_MODELS_URL = `${OPENROUTER_BASE_URL}/models`
const ATTEMPT_TIMEOUT_MS = 10000
const TOTAL_DEADLINE_MS = 24000
const PRICING_TIMEOUT_MS = 4000
const PRICING_CACHE_TTL_MS = 60 * 60 * 1000
const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const DEFAULT_MAX_TOKENS = 1200
const MAX_TRANSIENT_RETRIES_PER_MODEL = 1
const MAX_TOOL_ROUNDS = 2

export interface ModelPricing {
  inputPricePerMillion: number
  outputPricePerMillion: number
}

let cachedPricingMap: Map<string, ModelPricing> | null = null
let cachedPricingExpiresAt = 0

export interface WorkspaceSnapshot {
  businessName: string
  userRole: 'ADMIN' | 'STAFF'
  lowStockThreshold: number
  productCount: number
  inventoryValue: number
  lowStockProducts: Array<{ name: string; sku: string; stock: number; unit: string }>
  categoryValues: Array<{ category: string; value: number; skus: number }>
  ordersCount: number
  completedOrdersCount: number
  pendingOrdersCount: number
  salesCount: number
  totalRevenue: number
  customerCount: number
  vipCustomers: Array<{ name: string; totalSpent: number }>
  totalCustomerSpend: number
  openPurchaseOrdersCount: number
  activeEmployeesCount: number | null
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface ModelAttemptRecord {
  model: string
  ok: boolean
  status: AIRequestStatus
  httpStatus?: number | null
  durationMs: number
  inputTokens: number | null
  outputTokens: number | null
  totalCost: number | null
  reason?: string
}

export interface AIAssistantReply {
  requestId: string
  reply: string
  model: string
  provider: 'openrouter' | 'local-fallback'
  capability: AICapability
  attemptedModels: ModelAttemptRecord[]
  fallbackUsed: boolean
  usage: {
    inputTokens: number | null
    outputTokens: number | null
    totalCost: number | null
  }
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

export function validateVisionImageDataUrl(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined
  if (typeof raw !== 'string') {
    throw new Error('Invalid image attachment format.')
  }
  const match = raw.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/)
  if (!match) {
    throw new Error('Only PNG, JPEG, or WebP images are supported for Vision analysis.')
  }
  const approxBytes = Math.floor((match[2].length * 3) / 4)
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new Error('Image size must be 3 MB or smaller.')
  }
  return raw
}

export function resolvePriorityModels(
  configured?: string[],
  mode: 'chat' | 'vision' = 'chat'
): string[] {
  const defaults =
    mode === 'vision'
      ? OPENROUTER_DEFAULT_VISION_MODELS
      : OPENROUTER_DEFAULT_PRIORITY_MODELS
  const cleanedConfigured = (configured ?? [])
    .map((model) => model.trim())
    .filter(Boolean)
  const source =
    cleanedConfigured.length > 0 ? cleanedConfigured : [...defaults]
  const seen = new Set<string>()
  const ordered: string[] = []

  for (const model of source) {
    if (!seen.has(model)) {
      seen.add(model)
      ordered.push(model)
    }
  }

  return ordered
}

export async function getOpenRouterPricingMap(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<Map<string, ModelPricing>> {
  const now = Date.now()
  if (cachedPricingMap && now < cachedPricingExpiresAt) {
    return cachedPricingMap
  }

  const map = new Map<string, ModelPricing>()
  if (!apiKey) return map

  try {
    const res = await fetchImpl(OPENROUTER_MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(PRICING_TIMEOUT_MS),
    })
    if (!res.ok) return map
    const body = (await res.json()) as {
      data?: Array<{ id?: string; pricing?: { prompt?: string | number; completion?: string | number } }>
    }
    for (const entry of body.data ?? []) {
      if (!entry.id || !entry.pricing) continue
      const promptPerToken = Number(entry.pricing.prompt)
      const completionPerToken = Number(entry.pricing.completion)
      if (Number.isFinite(promptPerToken) && Number.isFinite(completionPerToken)) {
        map.set(entry.id, {
          inputPricePerMillion: Math.round(promptPerToken * 1_000_000 * 1_000_000) / 1_000_000,
          outputPricePerMillion: Math.round(completionPerToken * 1_000_000 * 1_000_000) / 1_000_000,
        })
      }
    }
    if (map.size > 0) {
      cachedPricingMap = map
      cachedPricingExpiresAt = now + PRICING_CACHE_TTL_MS
    }
  } catch {
    // Non-fatal: pricing stays NULL in AIUsageLog if provider catalog is unreachable
  }
  return map
}

export function clearPricingCacheForTests() {
  cachedPricingMap = null
  cachedPricingExpiresAt = 0
}

export function buildSystemPrompt(snapshot: WorkspaceSnapshot): string {
  const lowStockList =
    snapshot.lowStockProducts.length > 0
      ? snapshot.lowStockProducts
          .slice(0, 12)
          .map((p) => `${p.name} (${p.sku}: ${p.stock} ${p.unit})`)
          .join('; ')
      : 'None'

  const categorySummary =
    snapshot.categoryValues.length > 0
      ? snapshot.categoryValues
          .map((c) => `${c.category}: ${formatInr(c.value)} (${c.skus} SKUs)`)
          .join('; ')
      : 'No products yet'

  const vipSummary =
    snapshot.vipCustomers.length > 0
      ? snapshot.vipCustomers
          .slice(0, 8)
          .map((c) => `${c.name} (${formatInr(c.totalSpent)})`)
          .join('; ')
      : 'None'

  const teamLine =
    snapshot.userRole === 'ADMIN' && snapshot.activeEmployeesCount !== null
      ? `Active Employees: ${snapshot.activeEmployeesCount}`
      : 'Employee directory: restricted to ADMIN'

  return [
    'You are BizFlow AI Copilot, a friendly business assistant for non-technical shop owners, retailers, and wholesalers.',
    'Answer strictly using the verified business metrics below or attached image details. Never invent numbers, SKUs, or external API statuses.',
    'Use simple, easy-to-understand everyday language without technical jargon. Keep replies practical and concise (under 180 words unless asked for details). Use Indian Rupees (₹).',
    '',
    `Business: ${snapshot.businessName}`,
    `Caller Role: ${snapshot.userRole}`,
    `Products: ${snapshot.productCount} SKUs | Inventory Valuation: ${formatInr(snapshot.inventoryValue)}`,
    `Low-Stock Limit: < ${snapshot.lowStockThreshold} units | Low-Stock Items (${snapshot.lowStockProducts.length}): ${lowStockList}`,
    `Categories: ${categorySummary}`,
    `Transactions: ${snapshot.ordersCount} Orders (${snapshot.completedOrdersCount} completed, ${snapshot.pendingOrdersCount} open) + ${snapshot.salesCount} POS Sales | Total Revenue: ${formatInr(snapshot.totalRevenue)}`,
    `Open Purchase Orders (Ordered/Partially Received): ${snapshot.openPurchaseOrdersCount}`,
    `Customers: ${snapshot.customerCount} total | Lifetime Customer Spend: ${formatInr(snapshot.totalCustomerSpend)} | VIP Customers: ${vipSummary}`,
    teamLine,
  ].join('\n')
}

export function buildDeterministicBusinessReply(
  promptText: string,
  snapshot: WorkspaceSnapshot
): string {
  const q = promptText.toLowerCase()

  if (q.includes('restock') || q.includes('stock') || q.includes('low')) {
    if (snapshot.lowStockProducts.length === 0) {
      return `All ${snapshot.productCount} products currently have at least ${snapshot.lowStockThreshold} units in stock.`
    }
    const list = snapshot.lowStockProducts
      .slice(0, 10)
      .map((p) => `${p.name} (${p.sku}: ${p.stock} ${p.unit} left)`)
      .join(', ')
    return `You have ${snapshot.lowStockProducts.length} product(s) running low (below ${snapshot.lowStockThreshold} units): ${list}. Visit Purchases to place a reorder.`
  }

  if (q.includes('revenue') || q.includes('order') || q.includes('sales')) {
    return `Tracked sales for ${snapshot.businessName} total ${formatInr(snapshot.totalRevenue)} across ${snapshot.ordersCount} orders (${snapshot.completedOrdersCount} completed, ${snapshot.pendingOrdersCount} open) and ${snapshot.salesCount} POS bills.`
  }

  if (q.includes('customer') || q.includes('vip')) {
    const vipNames = snapshot.vipCustomers
      .slice(0, 8)
      .map((c) => `${c.name} (${formatInr(c.totalSpent)})`)
      .join(', ')
    return `You currently have ${snapshot.vipCustomers.length} VIP customer(s): ${vipNames || 'None yet'}. Total recorded customer spend across ${snapshot.customerCount} profile(s) is ${formatInr(snapshot.totalCustomerSpend)}.`
  }

  if (q.includes('category') || q.includes('inventory') || q.includes('value')) {
    const breakdown = snapshot.categoryValues
      .map((c) => `${c.category}: ${formatInr(c.value)}`)
      .join(' · ')
    return `Total stock value is ${formatInr(snapshot.inventoryValue)} across ${snapshot.productCount} products. Breakdown: ${breakdown || 'No stock added yet'}.`
  }

  const teamSnippet =
    snapshot.userRole === 'ADMIN' && snapshot.activeEmployeesCount !== null
      ? `, and ${snapshot.activeEmployeesCount} active team members`
      : ''

  return `Summary for ${snapshot.businessName}: ${snapshot.productCount} products valued at ${formatInr(snapshot.inventoryValue)}, ${snapshot.ordersCount + snapshot.salesCount} orders and sales totaling ${formatInr(snapshot.totalRevenue)}, ${snapshot.customerCount} customers${teamSnippet}. Ask about low stock, sales, or VIP customers anytime.`
}

function extractMessageContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return ''

  const message = (choices[0] as { message?: { content?: unknown } })?.message
  const content = message?.content

  if (typeof content === 'string') return content.trim()

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text
        }
        return ''
      })
      .join('')
      .trim()
  }

  return ''
}

function extractTokenUsage(payload: unknown): {
  inputTokens: number | null
  outputTokens: number | null
} {
  if (!payload || typeof payload !== 'object') {
    return { inputTokens: null, outputTokens: null }
  }
  const usage = (payload as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } }).usage
  if (!usage || typeof usage !== 'object') {
    return { inputTokens: null, outputTokens: null }
  }
  const inputTokens =
    typeof usage.prompt_tokens === 'number' && Number.isFinite(usage.prompt_tokens)
      ? Math.max(0, Math.trunc(usage.prompt_tokens))
      : null
  const outputTokens =
    typeof usage.completion_tokens === 'number' && Number.isFinite(usage.completion_tokens)
      ? Math.max(0, Math.trunc(usage.completion_tokens))
      : null
  return { inputTokens, outputTokens }
}

const WORKSPACE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_workspace_metrics',
      description: 'Get verified live business inventory, low-stock items, order/sales revenue, and customer totals.',
      parameters: {
        type: 'object',
        properties: {
          focus: {
            type: 'string',
            enum: ['all', 'inventory', 'sales', 'customers'],
          },
        },
        required: ['focus'],
      },
    },
  },
]

function executeWorkspaceTool(focus: string, snapshot: WorkspaceSnapshot): string {
  if (focus === 'inventory') {
    return JSON.stringify({
      productCount: snapshot.productCount,
      inventoryValue: snapshot.inventoryValue,
      lowStockThreshold: snapshot.lowStockThreshold,
      lowStockProducts: snapshot.lowStockProducts,
      categoryValues: snapshot.categoryValues,
    })
  }
  if (focus === 'sales') {
    return JSON.stringify({
      totalRevenue: snapshot.totalRevenue,
      ordersCount: snapshot.ordersCount,
      completedOrdersCount: snapshot.completedOrdersCount,
      pendingOrdersCount: snapshot.pendingOrdersCount,
      salesCount: snapshot.salesCount,
      openPurchaseOrdersCount: snapshot.openPurchaseOrdersCount,
    })
  }
  if (focus === 'customers') {
    return JSON.stringify({
      customerCount: snapshot.customerCount,
      totalCustomerSpend: snapshot.totalCustomerSpend,
      vipCustomers: snapshot.vipCustomers,
    })
  }
  return JSON.stringify(snapshot)
}

function parseSafeJson(rawText: string): unknown {
  const trimmed = rawText.trim()
  if (!trimmed) return null
  try {
    return JSON.parse(trimmed)
  } catch {
    return null
  }
}

function extractProviderError(payload: unknown, fallbackStatus?: number): {
  message: string
  code?: number
} | null {
  if (!payload || typeof payload !== 'object') return null
  const errObj = (payload as {
    error?: { message?: unknown; code?: unknown; metadata?: { raw?: unknown } }
  }).error
  if (!errObj || typeof errObj !== 'object') return null
  const code =
    typeof errObj.code === 'number'
      ? errObj.code
      : typeof errObj.code === 'string' && /^\d+$/.test(errObj.code)
        ? Number(errObj.code)
        : fallbackStatus
  const rawMeta =
    errObj.metadata && typeof errObj.metadata.raw === 'string'
      ? errObj.metadata.raw
      : ''
  const msg = typeof errObj.message === 'string' ? errObj.message : 'Provider error'
  const detail = rawMeta ? `${msg} (${rawMeta})` : msg
  return { message: detail, code }
}

function classifyHttpFailure(statusCode: number, reason: string): AIRequestStatus {
  if (statusCode === 429) return 'RATE_LIMITED'
  if (statusCode === 408 || statusCode === 504 || /timeout/i.test(reason)) {
    return 'TIMEOUT'
  }
  return 'FAILED'
}

function isTransientStatus(status: AIRequestStatus, httpStatus: number | null): boolean {
  if (status === 'RATE_LIMITED' || status === 'TIMEOUT') return true
  return httpStatus !== null && [408, 429, 500, 502, 503, 504].includes(httpStatus)
}

export async function askOpenRouterWithFallback(params: {
  prompt: string
  history?: ChatHistoryTurn[]
  snapshot: WorkspaceSnapshot
  apiKey: string
  models?: string[]
  visionModels?: string[]
  imageDataUrl?: string
  structuredJson?: boolean
  businessId?: string
  userId?: string | null
  fetchImpl?: typeof fetch
  pricingMapOverride?: Map<string, ModelPricing>
  attemptTimeoutMs?: number
  totalDeadlineMs?: number
  retryDelayMs?: number
  maxRetriesPerModel?: number
}): Promise<AIAssistantReply> {
  const overallStarted = Date.now()
  const requestId = crypto.randomUUID()
  const isVision = Boolean(params.imageDataUrl)
  const capability: AICapability = isVision
    ? 'VISION'
    : params.structuredJson
      ? 'STRUCTURED'
      : 'CHAT'
  const orderedModels = resolvePriorityModels(
    isVision ? params.visionModels : params.models,
    isVision ? 'vision' : 'chat'
  )
  const attemptedModels: ModelAttemptRecord[] = []
  const fetchFn = params.fetchImpl ?? fetch
  const attemptTimeoutMs = params.attemptTimeoutMs ?? ATTEMPT_TIMEOUT_MS
  const totalDeadlineMs = params.totalDeadlineMs ?? TOTAL_DEADLINE_MS
  const retryDelayMs = params.retryDelayMs ?? 300
  const maxRetriesPerModel = params.maxRetriesPerModel ?? MAX_TRANSIENT_RETRIES_PER_MODEL

  if (!params.apiKey) {
    const reply = buildDeterministicBusinessReply(params.prompt, params.snapshot)
    if (params.businessId) {
      await logAIUsage({
        requestId,
        businessId: params.businessId,
        userId: params.userId,
        model: 'bizflow-deterministic-fallback',
        provider: 'local-fallback',
        capability,
        inputTokens: null,
        outputTokens: null,
        inputPricePerMillion: null,
        outputPricePerMillion: null,
        status: 'FALLBACK',
        durationMs: 0,
        errorDetails: 'Provider API key is not configured on the server.',
      })
    }
    return {
      requestId,
      reply,
      model: 'bizflow-deterministic-fallback',
      provider: 'local-fallback',
      capability,
      attemptedModels,
      fallbackUsed: true,
      usage: { inputTokens: null, outputTokens: null, totalCost: null },
    }
  }

  const pricingMap =
    params.pricingMapOverride ??
    (await getOpenRouterPricingMap(params.apiKey, fetchFn))

  const systemPrompt = buildSystemPrompt(params.snapshot)
  const cleanHistory = (params.history ?? []).slice(-6).map((turn) => ({
    role: turn.role,
    content: turn.content,
  }))
  const userMessageContent = params.imageDataUrl
    ? [
        { type: 'text', text: params.prompt },
        { type: 'image_url', image_url: { url: params.imageDataUrl } },
      ]
    : params.prompt

  const postCompletion = async (
    payloadBody: Record<string, unknown>,
    signalMs: number
  ) =>
    fetchFn(OPENROUTER_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://bizflow-ai-mu.vercel.app',
        'X-Title': 'BizFlow AI',
      },
      body: JSON.stringify(payloadBody),
      signal: AbortSignal.timeout(signalMs),
    })

  const recordFailureAttempt = async (
    model: string,
    startedAt: number,
    status: AIRequestStatus,
    httpStatus: number | null,
    rawReason: string,
    cap: AICapability,
    modelPricing: ModelPricing | null,
    inputTokens: number | null = null,
    outputTokens: number | null = null
  ) => {
    const durationMs = Date.now() - startedAt
    const reason = redactSensitiveText(rawReason, 240)
    attemptedModels.push({
      model,
      ok: false,
      status,
      httpStatus,
      durationMs,
      inputTokens,
      outputTokens,
      totalCost: null,
      reason,
    })
    if (params.businessId) {
      await logAIUsage({
        requestId,
        businessId: params.businessId,
        userId: params.userId,
        model,
        provider: 'openrouter',
        capability: cap,
        inputTokens,
        outputTokens,
        inputPricePerMillion: modelPricing?.inputPricePerMillion ?? null,
        outputPricePerMillion: modelPricing?.outputPricePerMillion ?? null,
        status,
        httpStatus,
        durationMs,
        errorDetails: reason,
      })
    }
  }

  for (let index = 0; index < orderedModels.length; index++) {
    const model = orderedModels[index]
    const modelPricing = pricingMap.get(model) ?? null

    for (let retryAttempt = 0; retryAttempt <= maxRetriesPerModel; retryAttempt++) {
      const remainingBudgetMs = totalDeadlineMs - (Date.now() - overallStarted)
      if (remainingBudgetMs < 800) {
        break
      }

      if (retryAttempt > 0) {
        const expDelay = Math.min(1500, retryDelayMs * 2 ** retryAttempt)
        if (expDelay > 0 && remainingBudgetMs > expDelay + 1200) {
          await new Promise((resolve) => setTimeout(resolve, expDelay))
        }
      } else if (index > 0 && retryDelayMs > 0 && remainingBudgetMs > 4000) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
      }

      const started = Date.now()

      try {
        const baseMessages: Array<Record<string, unknown>> = [
          { role: 'system', content: systemPrompt },
          ...cleanHistory,
          { role: 'user', content: userMessageContent },
        ]
        const baseBody: Record<string, unknown> = {
          model,
          messages: baseMessages,
          temperature: 0.3,
          max_tokens: DEFAULT_MAX_TOKENS,
        }
        const initialBody: Record<string, unknown> = { ...baseBody }
        if (params.structuredJson) {
          initialBody.response_format = { type: 'json_object' }
        } else if (!isVision) {
          initialBody.tools = WORKSPACE_TOOLS
          initialBody.tool_choice = 'auto'
        }

        const callTimeoutMs = Math.max(
          500,
          Math.min(attemptTimeoutMs, totalDeadlineMs - (Date.now() - overallStarted))
        )
        let response = await postCompletion(initialBody, callTimeoutMs)
        let rawText = await response.text()
        let parsedBody = parseSafeJson(rawText)

        // Retry once on the same model without tools if upstream endpoint rejects tool syntax
        if (
          !response.ok &&
          !isVision &&
          !params.structuredJson &&
          [400, 404, 422].includes(response.status) &&
          /tool|function|tool_choice|unsupported|support/i.test(rawText)
        ) {
          const retryTimeoutMs = Math.max(
            500,
            Math.min(attemptTimeoutMs, totalDeadlineMs - (Date.now() - overallStarted))
          )
          if (retryTimeoutMs >= 500) {
            response = await postCompletion(baseBody, retryTimeoutMs)
            rawText = await response.text()
            parsedBody = parseSafeJson(rawText)
          }
        }

        const bodyErr = extractProviderError(parsedBody, response.status)
        if (!response.ok || bodyErr) {
          const effectiveStatus = bodyErr?.code ?? response.status
          const reason = bodyErr
            ? `HTTP ${effectiveStatus}: ${bodyErr.message}`
            : `HTTP ${response.status}: ${rawText.slice(0, 180) || 'Upstream error'}`
          const failureStatus = classifyHttpFailure(effectiveStatus, reason)
          await recordFailureAttempt(
            model,
            started,
            failureStatus,
            effectiveStatus || response.status,
            reason,
            capability,
            modelPricing
          )
          if (
            retryAttempt < maxRetriesPerModel &&
            isTransientStatus(failureStatus, effectiveStatus || response.status) &&
            totalDeadlineMs - (Date.now() - overallStarted) > 2500
          ) {
            continue
          }
          break
        }

        let data = (parsedBody ?? {}) as {
          choices?: Array<{
            message?: {
              content?: unknown
              tool_calls?: Array<{
                id?: string
                function?: { name?: string; arguments?: string }
              }>
            }
          }>
          usage?: unknown
        }

        let { inputTokens, outputTokens } = extractTokenUsage(data)
        let effectiveCapability: AICapability = capability
        let conversationMessages = [...baseMessages]
        let toolRoundFailed = false

        // Execute bounded authorized tool-calling loop (supporting multiple calls & up to MAX_TOOL_ROUNDS rounds)
        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const toolCalls = data?.choices?.[0]?.message?.tool_calls
          if (!Array.isArray(toolCalls) || toolCalls.length === 0 || extractMessageContent(data)) {
            break
          }

          effectiveCapability = 'TOOL_CALL'
          const toolResponses = toolCalls.map((call, tcIdx) => {
            const requestedTool = call.function?.name
            let focus = 'all'
            try {
              const parsedArgs = JSON.parse(call.function?.arguments ?? '{}') as { focus?: string }
              if (typeof parsedArgs.focus === 'string') focus = parsedArgs.focus
            } catch {
              focus = 'all'
            }
            const toolResultText =
              requestedTool === 'get_workspace_metrics'
                ? executeWorkspaceTool(focus, params.snapshot)
                : JSON.stringify({ error: 'Tool not permitted' })

            return {
              role: 'tool',
              tool_call_id: call.id ?? `call_${round}_${tcIdx}`,
              content: toolResultText,
            }
          })

          conversationMessages = [
            ...conversationMessages,
            data.choices?.[0]?.message as Record<string, unknown>,
            ...toolResponses,
          ]

          const followUpTimeoutMs = Math.max(
            500,
            Math.min(attemptTimeoutMs, totalDeadlineMs - (Date.now() - overallStarted))
          )
          const followUpRes = await postCompletion(
            {
              model,
              messages: conversationMessages,
              ...(round === 0 && !isVision
                ? { tools: WORKSPACE_TOOLS, tool_choice: 'auto' }
                : {}),
              temperature: 0.3,
              max_tokens: DEFAULT_MAX_TOKENS,
            },
            followUpTimeoutMs
          )
          const followRaw = await followUpRes.text()
          const followParsed = parseSafeJson(followRaw)
          const followErr = extractProviderError(followParsed, followUpRes.status)
          if (!followUpRes.ok || followErr) {
            const effectiveStatus = followErr?.code ?? followUpRes.status
            const reason = followErr
              ? `Tool follow-up HTTP ${effectiveStatus}: ${followErr.message}`
              : `Tool follow-up HTTP ${followUpRes.status}: ${followRaw.slice(0, 160) || 'Upstream error'}`
            await recordFailureAttempt(
              model,
              started,
              classifyHttpFailure(effectiveStatus, reason),
              effectiveStatus || followUpRes.status,
              reason,
              effectiveCapability,
              modelPricing,
              inputTokens,
              outputTokens
            )
            toolRoundFailed = true
            break
          }

          data = (followParsed ?? {}) as typeof data
          const followUsage = extractTokenUsage(data)
          if (inputTokens !== null && followUsage.inputTokens !== null) {
            inputTokens += followUsage.inputTokens
          } else if (followUsage.inputTokens !== null) {
            inputTokens = followUsage.inputTokens
          }
          if (outputTokens !== null && followUsage.outputTokens !== null) {
            outputTokens += followUsage.outputTokens
          } else if (followUsage.outputTokens !== null) {
            outputTokens = followUsage.outputTokens
          }
        }

        if (toolRoundFailed) {
          break
        }

        const durationMs = Date.now() - started
        const text = extractMessageContent(data)
        if (!text) {
          await recordFailureAttempt(
            model,
            started,
            'FAILED',
            response.status,
            'Empty model response',
            effectiveCapability,
            modelPricing,
            inputTokens,
            outputTokens
          )
          break
        }

        if (params.structuredJson) {
          try {
            JSON.parse(text)
          } catch {
            await recordFailureAttempt(
              model,
              started,
              'FAILED',
              response.status,
              'Invalid JSON response',
              effectiveCapability,
              modelPricing,
              inputTokens,
              outputTokens
            )
            break
          }
        }

        const totalCost =
          inputTokens !== null &&
          outputTokens !== null &&
          modelPricing !== null
            ? Math.round(
                ((inputTokens / 1_000_000) * modelPricing.inputPricePerMillion +
                  (outputTokens / 1_000_000) * modelPricing.outputPricePerMillion) *
                  100_000_000
              ) / 100_000_000
            : null

        attemptedModels.push({
          model,
          ok: true,
          status: 'SUCCESS',
          httpStatus: response.status,
          durationMs,
          inputTokens,
          outputTokens,
          totalCost,
        })

        if (params.businessId) {
          await logAIUsage({
            requestId,
            businessId: params.businessId,
            userId: params.userId,
            model,
            provider: 'openrouter',
            capability: effectiveCapability,
            inputTokens,
            outputTokens,
            inputPricePerMillion: modelPricing?.inputPricePerMillion ?? null,
            outputPricePerMillion: modelPricing?.outputPricePerMillion ?? null,
            status: 'SUCCESS',
            httpStatus: response.status,
            durationMs,
          })
          void logAppEvent({
            businessId: params.businessId,
            userId: params.userId,
            category: 'AI',
            action: 'AI_REQUEST_SUCCESS',
            message: `Completed ${effectiveCapability} request using ${model}`,
            statusCode: 200,
            metadata: { requestId, model, fallbackUsed: index > 0 || retryAttempt > 0, durationMs },
          })
        }

        return {
          requestId,
          reply: text,
          model,
          provider: 'openrouter',
          capability: effectiveCapability,
          attemptedModels,
          fallbackUsed: index > 0 || retryAttempt > 0,
          usage: { inputTokens, outputTokens, totalCost },
        }
      } catch (err) {
        const rawName = err instanceof Error ? err.name : 'Error'
        const rawMsg = err instanceof Error ? err.message : String(err)
        const isTimeout =
          rawName === 'TimeoutError' ||
          rawName === 'AbortError' ||
          /timeout|aborted/i.test(rawMsg)
        const failureStatus: AIRequestStatus = isTimeout ? 'TIMEOUT' : 'FAILED'
        await recordFailureAttempt(
          model,
          started,
          failureStatus,
          null,
          rawMsg,
          capability,
          modelPricing
        )
        if (
          retryAttempt < maxRetriesPerModel &&
          isTransientStatus(failureStatus, null) &&
          totalDeadlineMs - (Date.now() - overallStarted) > 2500
        ) {
          continue
        }
        break
      }
    }
  }

  const fallbackReply = buildDeterministicBusinessReply(
    params.prompt,
    params.snapshot
  )
  if (params.businessId) {
    await logAIUsage({
      requestId,
      businessId: params.businessId,
      userId: params.userId,
      model: 'bizflow-deterministic-fallback',
      provider: 'local-fallback',
      capability,
      inputTokens: null,
      outputTokens: null,
      inputPricePerMillion: null,
      outputPricePerMillion: null,
      status: 'FALLBACK',
      durationMs: 0,
      errorDetails: 'All configured OpenRouter models failed or rate-limited.',
    })
    void logAppEvent({
      businessId: params.businessId,
      userId: params.userId,
      category: 'AI',
      level: 'WARN',
      action: 'AI_REQUEST_FALLBACK',
      message: 'All OpenRouter models unavailable; used local deterministic fallback',
      statusCode: 200,
      metadata: { requestId, attemptedCount: attemptedModels.length },
    })
  }

  return {
    requestId,
    reply: fallbackReply,
    model: 'bizflow-deterministic-fallback',
    provider: 'local-fallback',
    capability,
    attemptedModels,
    fallbackUsed: true,
    usage: { inputTokens: null, outputTokens: null, totalCost: null },
  }
}
