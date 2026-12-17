export const OPENROUTER_DEFAULT_PRIORITY_MODELS = [
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
] as const

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions'
const ATTEMPT_TIMEOUT_MS = 15000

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
  status?: number
  reason?: string
}

export interface AIAssistantReply {
  reply: string
  model: string
  provider: 'openrouter' | 'local-fallback'
  attemptedModels: ModelAttemptRecord[]
  fallbackUsed: boolean
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

export function resolvePriorityModels(configured?: string[]): string[] {
  const source =
    configured && configured.length > 0
      ? configured
      : [...OPENROUTER_DEFAULT_PRIORITY_MODELS]
  const seen = new Set<string>()
  const ordered: string[] = []

  // Ensure nvidia/nemotron-3.5-super-vl:free stays highest priority unless intentionally absent
  if (source.includes('nvidia/nemotron-3.5-super-vl:free')) {
    seen.add('nvidia/nemotron-3.5-super-vl:free')
    ordered.push('nvidia/nemotron-3.5-super-vl:free')
  }

  for (const model of source) {
    const trimmed = model.trim()
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed)
      ordered.push(trimmed)
    }
  }

  return ordered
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
    'You are BizFlow AI Copilot, a concise operational assistant for small businesses, retailers, and wholesalers.',
    'Answer strictly using the verified live business metrics below. Never invent numbers, SKUs, or external payment/API statuses.',
    'Keep responses practical, clear, and concise (under 180 words unless detailed breakdown is requested). Use Indian Rupees (₹).',
    '',
    `Business: ${snapshot.businessName}`,
    `Caller Role: ${snapshot.userRole}`,
    `Products: ${snapshot.productCount} SKUs | Inventory Valuation: ${formatInr(snapshot.inventoryValue)}`,
    `Low-Stock Threshold: < ${snapshot.lowStockThreshold} units | Low-Stock Items (${snapshot.lowStockProducts.length}): ${lowStockList}`,
    `Categories: ${categorySummary}`,
    `Transactions: ${snapshot.ordersCount} Orders (${snapshot.completedOrdersCount} completed, ${snapshot.pendingOrdersCount} pending/processing) + ${snapshot.salesCount} POS Sales | Total Revenue: ${formatInr(snapshot.totalRevenue)}`,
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
    return `You have ${snapshot.lowStockProducts.length} product(s) below your threshold of ${snapshot.lowStockThreshold} units: ${list}. Consider creating a Purchase Order in Purchases to restock them.`
  }

  if (q.includes('revenue') || q.includes('order') || q.includes('sales')) {
    return `Tracked transactions for ${snapshot.businessName} total ${formatInr(snapshot.totalRevenue)} across ${snapshot.ordersCount} orders (${snapshot.completedOrdersCount} completed, ${snapshot.pendingOrdersCount} open) and ${snapshot.salesCount} POS sales.`
  }

  if (q.includes('customer') || q.includes('vip')) {
    const vipNames = snapshot.vipCustomers
      .slice(0, 8)
      .map((c) => `${c.name} (${formatInr(c.totalSpent)})`)
      .join(', ')
    return `You currently have ${snapshot.vipCustomers.length} VIP customer(s): ${vipNames || 'None yet'}. Total tracked customer spend across ${snapshot.customerCount} profile(s) is ${formatInr(snapshot.totalCustomerSpend)}.`
  }

  if (q.includes('category') || q.includes('inventory') || q.includes('value')) {
    const breakdown = snapshot.categoryValues
      .map((c) => `${c.category}: ${formatInr(c.value)}`)
      .join(' · ')
    return `Total inventory valuation is ${formatInr(snapshot.inventoryValue)} across ${snapshot.productCount} SKUs. Breakdown: ${breakdown || 'No inventory recorded yet'}.`
  }

  const teamSnippet =
    snapshot.userRole === 'ADMIN' && snapshot.activeEmployeesCount !== null
      ? `, and ${snapshot.activeEmployeesCount} active employees`
      : ''

  return `Snapshot for ${snapshot.businessName}: ${snapshot.productCount} products valued at ${formatInr(snapshot.inventoryValue)}, ${snapshot.ordersCount + snapshot.salesCount} transactions totaling ${formatInr(snapshot.totalRevenue)}, ${snapshot.customerCount} customers${teamSnippet}. Ask about restocking, revenue, VIP customers, or category valuation!`
}

function extractMessageContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return ''

  const message = (choices[0] as { message?: { content?: unknown } })?.message
  const content = message?.content

  if (typeof content === 'string') {
    return content.trim()
  }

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

export async function askOpenRouterWithFallback(params: {
  prompt: string
  history?: ChatHistoryTurn[]
  snapshot: WorkspaceSnapshot
  apiKey: string
  models?: string[]
  fetchImpl?: typeof fetch
}): Promise<AIAssistantReply> {
  const orderedModels = resolvePriorityModels(params.models)
  const attemptedModels: ModelAttemptRecord[] = []
  const fetchFn = params.fetchImpl ?? fetch

  if (!params.apiKey) {
    return {
      reply: buildDeterministicBusinessReply(params.prompt, params.snapshot),
      model: 'bizflow-deterministic-fallback',
      provider: 'local-fallback',
      attemptedModels,
      fallbackUsed: true,
    }
  }

  const systemPrompt = buildSystemPrompt(params.snapshot)
  const cleanHistory = (params.history ?? []).slice(-6).map((turn) => ({
    role: turn.role,
    content: turn.content,
  }))

  for (let index = 0; index < orderedModels.length; index++) {
    const model = orderedModels[index]
    try {
      const response = await fetchFn(OPENROUTER_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://bizflow-ai-mu.vercel.app',
          'X-Title': 'BizFlow AI',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...cleanHistory,
            { role: 'user', content: params.prompt },
          ],
          temperature: 0.35,
          max_tokens: 550,
        }),
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      })

      if (!response.ok) {
        attemptedModels.push({
          model,
          ok: false,
          status: response.status,
          reason: `HTTP ${response.status}`,
        })
        continue
      }

      const data = (await response.json()) as unknown
      const text = extractMessageContent(data)
      if (!text) {
        attemptedModels.push({
          model,
          ok: false,
          status: response.status,
          reason: 'Empty response content',
        })
        continue
      }

      attemptedModels.push({ model, ok: true, status: response.status })
      return {
        reply: text,
        model,
        provider: 'openrouter',
        attemptedModels,
        fallbackUsed: index > 0,
      }
    } catch (err) {
      const reason =
        err instanceof Error ? err.name || 'Request error' : 'Request error'
      attemptedModels.push({ model, ok: false, reason })
    }
  }

  return {
    reply: buildDeterministicBusinessReply(params.prompt, params.snapshot),
    model: 'bizflow-deterministic-fallback',
    provider: 'local-fallback',
    attemptedModels,
    fallbackUsed: true,
  }
}
