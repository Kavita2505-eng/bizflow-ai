import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import { UserRole } from '@prisma/client'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'ai-assistant-test-secret-key-at-least-32-bytes'

const {
  OPENROUTER_DEFAULT_PRIORITY_MODELS,
  OPENROUTER_DEFAULT_VISION_MODELS,
  askOpenRouterWithFallback,
  resolvePriorityModels,
  validateVisionImageDataUrl,
} = await import('../src/lib/aiAssistant.js')
const { computeTokenCosts } = await import('../src/lib/logger.js')
const prismaMod = await import('../src/lib/prisma.js')
const authLib = await import('../src/lib/auth.js')
const { errorHandler } = await import('../src/lib/httpError.js')
const { requireAuth } = await import('../src/middleware/auth.js')
const { createAIRouter } = await import('../src/routes/ai.js')

const sampleSnapshot = {
  businessName: 'BizFlow Test Mart',
  userRole: 'ADMIN' as const,
  lowStockThreshold: 10,
  productCount: 2,
  inventoryValue: 12000,
  lowStockProducts: [{ name: 'Cold Brew', sku: 'SKU-CB-1', stock: 4, unit: 'litre' }],
  categoryValues: [{ category: 'Beverage', value: 12000, skus: 2 }],
  ordersCount: 1,
  completedOrdersCount: 1,
  pendingOrdersCount: 0,
  salesCount: 2,
  totalRevenue: 4500,
  customerCount: 2,
  vipCustomers: [{ name: 'Ananya', totalSpent: 3200 }],
  totalCustomerSpend: 4500,
  openPurchaseOrdersCount: 1,
  activeEmployeesCount: 3,
}

const store = {
  businesses: [{ id: 'biz_a', name: 'Alpha Retail', isActive: true }],
  users: [
    {
      id: 'u_admin',
      businessId: 'biz_a',
      email: 'admin@alpha.test',
      name: 'Admin Alpha',
      role: UserRole.ADMIN,
      tokenVersion: 0,
    },
    {
      id: 'u_staff',
      businessId: 'biz_a',
      email: 'staff@alpha.test',
      name: 'Staff Alpha',
      role: UserRole.STAFF,
      tokenVersion: 0,
    },
  ],
  products: [
    {
      id: 'p_a',
      businessId: 'biz_a',
      name: 'Rice',
      sku: 'SKU:RICE001',
      category: 'Grocery',
      unit: 'kg',
      price: 80,
      stock: 5,
    },
    {
      id: 'p_other',
      businessId: 'biz_other',
      name: 'Secret Foreign SKU',
      sku: 'SKU-FOREIGN',
      category: 'Other',
      unit: 'piece',
      price: 9999,
      stock: 1,
    },
  ],
}

const aiUsageLogs: any[] = []
const appLogs: any[] = []

Object.assign(prismaMod.prisma, {
  appLog: {
    create: async ({ data }: any) => {
      const row = { id: `log_${appLogs.length + 1}`, createdAt: new Date(), ...data }
      appLogs.push(row)
      return row
    },
    findMany: async ({ where }: any) =>
      appLogs.filter((r) => r.businessId === where.businessId),
  },
  aIUsageLog: {
    create: async ({ data }: any) => {
      const row = { id: `ai_${aiUsageLogs.length + 1}`, createdAt: new Date(), ...data }
      aiUsageLogs.push(row)
      return row
    },
    findMany: async ({ where }: any) =>
      aiUsageLogs.filter((r) => r.businessId === where.businessId),
    aggregate: async ({ where }: any) => {
      const rows = aiUsageLogs.filter((r) => r.businessId === where.businessId)
      const sumOrNull = (key: 'inputTokens' | 'outputTokens' | 'totalCost') => {
        const vals = rows.map((r) => r[key]).filter((v) => v !== null && v !== undefined)
        return vals.length > 0 ? vals.reduce((a, b) => a + Number(b), 0) : null
      }
      const avgDur =
        rows.length > 0
          ? rows.reduce((a, b) => a + Number(b.durationMs ?? 0), 0) / rows.length
          : null
      return {
        _count: { id: rows.length },
        _sum: {
          inputTokens: sumOrNull('inputTokens'),
          outputTokens: sumOrNull('outputTokens'),
          totalCost: sumOrNull('totalCost'),
        },
        _avg: { durationMs: avgDur },
      }
    },
  },
  user: {
    findUnique: async ({ where }: any) => {
      const u = store.users.find((x) => x.id === where.id)
      if (!u) return null
      return { ...u, business: store.businesses[0] }
    },
  },
  product: {
    findMany: async ({ where }: any) =>
      store.products.filter((p) => p.businessId === where.businessId),
  },
  order: { findMany: async () => [] },
  sale: { findMany: async () => [] },
  customer: { findMany: async () => [] },
  purchaseOrder: { findMany: async () => [] },
  businessSettings: { findUnique: async () => ({ lowStockThreshold: 10, businessName: 'Alpha Retail' }) },
  employee: {
    count: async () => 4,
  },
})

describe('OpenRouter AI Assistant Priority, Vision, Tooling & Cost Tracking', () => {
  it('honors configured OPENROUTER_MODELS and OPENROUTER_VISION_MODELS priority order and falls back to defaults when unset', () => {
    const orderedEnvChat = resolvePriorityModels([
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
      'google/gemma-4-31b-it:free',
    ])
    assert.deepEqual(orderedEnvChat, [
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
    ])

    assert.deepEqual(resolvePriorityModels(undefined, 'chat'), [
      ...OPENROUTER_DEFAULT_PRIORITY_MODELS,
    ])
    assert.deepEqual([...OPENROUTER_DEFAULT_PRIORITY_MODELS], [
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
      'nvidia/nemotron-3.5-super-vl:free',
    ])

    const orderedVision = resolvePriorityModels(undefined, 'vision')
    assert.deepEqual(orderedVision, [...OPENROUTER_DEFAULT_VISION_MODELS])
    assert.equal(orderedVision[0], 'nvidia/nemotron-3.5-super-vl:free')
  })

  it('validates Vision image attachments strictly (PNG/JPEG/WebP <= 3 MB)', () => {
    const validPng = 'data:image/png;base64,iVBORw0KGgo='
    assert.equal(validateVisionImageDataUrl(validPng), validPng)
    assert.equal(validateVisionImageDataUrl(undefined), undefined)
    assert.throws(() => validateVisionImageDataUrl('data:image/svg+xml;base64,AAAA'))
    const oversized = `data:image/png;base64,${'A'.repeat(4_500_000)}`
    assert.throws(() => validateVisionImageDataUrl(oversized))
  })

  it('uses Gemma 4 31B primary when healthy and falls back cleanly on 429/503/invalid responses', async () => {
    const seenPrimary: string[] = []
    const primaryRes = await askOpenRouterWithFallback({
      prompt: 'Summarize stock alerts',
      snapshot: sampleSnapshot,
      apiKey: 'test-key',
      pricingMapOverride: new Map([
        ['google/gemma-4-31b-it:free', { inputPricePerMillion: 0, outputPricePerMillion: 0 }],
      ]),
      fetchImpl: (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        seenPrimary.push(body.model)
        return new Response(
          JSON.stringify({
            usage: { prompt_tokens: 120, completion_tokens: 30 },
            choices: [{ message: { content: 'Cold Brew is low stock (4 litre).' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }) as typeof fetch,
    })

    assert.deepEqual(seenPrimary, ['google/gemma-4-31b-it:free'])
    assert.equal(primaryRes.model, 'google/gemma-4-31b-it:free')
    assert.equal(primaryRes.fallbackUsed, false)
    assert.equal(primaryRes.provider, 'openrouter')
    assert.equal(primaryRes.usage.inputTokens, 120)
    assert.equal(primaryRes.usage.outputTokens, 30)
    assert.equal(primaryRes.usage.totalCost, 0)

    // Simulate Gemma-31B 429 (bounded retry once then fallback) + Gemma-26B empty response -> Nemotron succeeds
    const seenFallback: string[] = []
    const fallbackRes = await askOpenRouterWithFallback({
      prompt: 'Summarize stock alerts',
      snapshot: sampleSnapshot,
      apiKey: 'test-key',
      retryDelayMs: 0,
      maxRetriesPerModel: 1,
      pricingMapOverride: new Map(),
      fetchImpl: (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        seenFallback.push(body.model)
        if (body.model === 'google/gemma-4-31b-it:free') {
          return new Response('rate limited', { status: 429 })
        }
        if (body.model === 'google/gemma-4-26b-a4b-it:free') {
          return new Response(
            JSON.stringify({ choices: [{ message: { content: '   ' } }] }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Fallback answer from Nemotron VL.' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }) as typeof fetch,
    })

    assert.deepEqual(seenFallback, [
      'google/gemma-4-31b-it:free',
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
      'nvidia/nemotron-3.5-super-vl:free',
    ])
    assert.equal(fallbackRes.model, 'nvidia/nemotron-3.5-super-vl:free')
    assert.equal(fallbackRes.fallbackUsed, true)
    assert.equal(fallbackRes.provider, 'openrouter')
    // Unavailable usage/pricing leaves totalCost as null rather than fabricating numbers
    assert.equal(fallbackRes.usage.totalCost, null)
  })

  it('handles Vision priority (Nemotron first), invalid JSON fallback, and exact cost math', async () => {
    const seenVision: string[] = []
    const visionRes = await askOpenRouterWithFallback({
      prompt: 'Read product SKU from label',
      snapshot: sampleSnapshot,
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      apiKey: 'test-key',
      pricingMapOverride: new Map([
        ['nvidia/nemotron-3.5-super-vl:free', { inputPricePerMillion: 0.5, outputPricePerMillion: 1.5 }],
      ]),
      fetchImpl: (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        seenVision.push(body.model)
        return new Response(
          JSON.stringify({
            usage: { prompt_tokens: 1000, completion_tokens: 200 },
            choices: [{ message: { content: 'Label shows SKU:RICE001.' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }) as typeof fetch,
    })

    assert.deepEqual(seenVision, ['nvidia/nemotron-3.5-super-vl:free'])
    assert.equal(visionRes.capability, 'VISION')
    // Cost check: (1000/1M)*0.5 + (200/1M)*1.5 = 0.0005 + 0.0003 = 0.0008
    assert.equal(visionRes.usage.totalCost, 0.0008)

    const costs = computeTokenCosts(500_000, 250_000, 0.4, 0.8)
    assert.equal(costs.inputCost, 0.2)
    assert.equal(costs.outputCost, 0.2)
    assert.equal(costs.totalCost, 0.4)
    assert.equal(computeTokenCosts(null, 100, 0.4, 0.8).totalCost, null)

    // Structured JSON mode: primary returns invalid JSON -> falls back to second model
    const jsonRes = await askOpenRouterWithFallback({
      prompt: 'Return JSON summary',
      snapshot: sampleSnapshot,
      structuredJson: true,
      apiKey: 'test-key',
      pricingMapOverride: new Map(),
      fetchImpl: (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        if (body.model === 'google/gemma-4-31b-it:free') {
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'Not valid JSON' } }] }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: '{"status":"ok","count":2}' } }] }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }) as typeof fetch,
    })
    assert.equal(jsonRes.capability, 'STRUCTURED')
    assert.equal(jsonRes.model, 'google/gemma-4-26b-a4b-it:free')
    assert.equal(JSON.parse(jsonRes.reply).status, 'ok')
  })

  it('falls back deterministically without throwing when all 3 OpenRouter models fail', async () => {
    const res = await askOpenRouterWithFallback({
      prompt: 'Which products need restocking?',
      snapshot: sampleSnapshot,
      apiKey: 'test-key',
      retryDelayMs: 0,
      maxRetriesPerModel: 0,
      fetchImpl: (async () => new Response('down', { status: 502 })) as typeof fetch,
    })

    assert.equal(res.provider, 'local-fallback')
    assert.equal(res.model, 'bizflow-deterministic-fallback')
    assert.equal(res.attemptedModels.length, 3)
    assert.match(res.reply, /Cold Brew/)
  })

  it('handles bounded exponential backoff retry recovery and multi-tool-call responses', async () => {
    let calls = 0
    const recovered = await askOpenRouterWithFallback({
      prompt: 'Summarize inventory and sales via tools',
      snapshot: sampleSnapshot,
      apiKey: 'test-key',
      retryDelayMs: 5,
      maxRetriesPerModel: 1,
      pricingMapOverride: new Map(),
      fetchImpl: (async (_url: any, init: any) => {
        calls++
        const body = JSON.parse(init.body)
        if (calls === 1) {
          return new Response('temporary 503', { status: 503 })
        }
        if (calls === 2) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: null,
                    tool_calls: [
                      { id: 'tc_inv', function: { name: 'get_workspace_metrics', arguments: '{"focus":"inventory"}' } },
                      { id: 'tc_sales', function: { name: 'get_workspace_metrics', arguments: '{"focus":"sales"}' } },
                    ],
                  },
                },
              ],
            }),
            { status: 200 }
          )
        }
        const toolReplies = body.messages.filter((m: any) => m.role === 'tool')
        assert.equal(toolReplies.length, 2)
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Combined inventory & sales metrics verified.' } }],
          }),
          { status: 200 }
        )
      }) as typeof fetch,
    })
    assert.equal(recovered.model, 'google/gemma-4-31b-it:free')
    assert.equal(recovered.capability, 'TOOL_CALL')
    assert.equal(recovered.fallbackUsed, true)
    assert.match(recovered.reply, /Combined inventory/)
  })

  describe('POST /api/ai/chat route auth & tenant isolation', () => {
    let server: ReturnType<express.Express['listen']>
    let baseUrl = ''
    let seenSystemPrompt = ''

    before(async () => {
      const app = express()
      app.use(express.json())
      app.use(
        '/api/ai',
        requireAuth,
        createAIRouter({
          apiKeyOverride: 'route-test-key',
          fetchImpl: (async (_url: any, init: any) => {
            const body = JSON.parse(init.body)
            seenSystemPrompt = body.messages[0].content
            return new Response(
              JSON.stringify({
                choices: [{ message: { content: 'Verified tenant reply.' } }],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            )
          }) as typeof fetch,
        })
      )
      app.use(errorHandler)
      await new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => resolve())
      })
      const addr = server.address()
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`
      }
    })

    after(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    })

    beforeEach(() => {
      seenSystemPrompt = ''
    })

    it('rejects unauthenticated access and scopes workspace context cleanly for STAFF vs ADMIN', async () => {
      const unauth = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'Hello' }),
      })
      assert.equal(unauth.status, 401)

      const staffToken = authLib.signAuthToken(store.users[1])
      const staffRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ prompt: 'Check stock' }),
      })
      assert.equal(staffRes.status, 200)
      assert.ok(seenSystemPrompt.includes('Rice'))
      assert.ok(!seenSystemPrompt.includes('Secret Foreign SKU'))
      assert.ok(seenSystemPrompt.includes('restricted to ADMIN'))

      // Verify tool_call execution loop + timeout fallback + ADMIN-only /usage log endpoint
      const toolAndTimeoutRes = await askOpenRouterWithFallback({
        prompt: 'Inspect low stock via tool',
        snapshot: sampleSnapshot,
        businessId: 'biz_a',
        userId: 'u_admin',
        apiKey: 'route-test-key',
        pricingMapOverride: new Map([
          ['google/gemma-4-26b-a4b-it:free', { inputPricePerMillion: 0, outputPricePerMillion: 0 }],
        ]),
        fetchImpl: (async (_url: any, init: any) => {
          const body = JSON.parse(init.body)
          if (body.model === 'google/gemma-4-31b-it:free') {
            const timeoutErr = new Error('The operation timed out')
            timeoutErr.name = 'TimeoutError'
            throw timeoutErr
          }
          if (body.messages.some((m: any) => m.role === 'tool')) {
            return new Response(
              JSON.stringify({
                usage: { prompt_tokens: 80, completion_tokens: 20 },
                choices: [{ message: { content: 'Cold Brew stock verified via workspace tool.' } }],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            )
          }
          return new Response(
            JSON.stringify({
              usage: { prompt_tokens: 40, completion_tokens: 15 },
              choices: [
                {
                  message: {
                    content: null,
                    tool_calls: [
                      {
                        id: 'tc_1',
                        function: { name: 'get_workspace_metrics', arguments: '{"focus":"low_stock"}' },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }) as typeof fetch,
      })

      assert.equal(toolAndTimeoutRes.capability, 'TOOL_CALL')
      assert.equal(toolAndTimeoutRes.model, 'google/gemma-4-26b-a4b-it:free')
      assert.equal(toolAndTimeoutRes.usage.inputTokens, 120)
      assert.equal(toolAndTimeoutRes.usage.outputTokens, 35)

      const staffUsage = await fetch(`${baseUrl}/api/ai/usage`, {
        headers: { authorization: `Bearer ${staffToken}` },
      })
      assert.equal(staffUsage.status, 403)

      const adminToken = authLib.signAuthToken(store.users[0])
      const adminUsage = await fetch(`${baseUrl}/api/ai/usage`, {
        headers: { authorization: `Bearer ${adminToken}` },
      })
      assert.equal(adminUsage.status, 200)
      const usageBody = (await adminUsage.json()) as {
        summary: { totalRequests: number }
        logs: Array<{ status: string; capability: string }>
      }
      assert.ok(usageBody.summary.totalRequests >= 2)
      assert.ok(usageBody.logs.some((l) => l.status === 'TIMEOUT'))
      assert.ok(usageBody.logs.some((l) => l.capability === 'TOOL_CALL'))
    })

    it('switches cleanly across HTTP 429, 503, JSON-wrapped error, tool-unsupported 400, and failed tool follow-up', async () => {
      const seenCalls: Array<{ model: string; hasTools: boolean }> = []
      const res1 = await askOpenRouterWithFallback({
        prompt: 'Check stock alerts',
        snapshot: sampleSnapshot,
        apiKey: 'test-key',
        retryDelayMs: 0,
        maxRetriesPerModel: 0,
        pricingMapOverride: new Map(),
        fetchImpl: (async (_url: any, init: any) => {
          const body = JSON.parse(init.body)
          seenCalls.push({ model: body.model, hasTools: Boolean(body.tools) })
          if (body.model === 'google/gemma-4-31b-it:free') {
            return new Response(
              JSON.stringify({
                error: {
                  message: 'Provider returned error',
                  code: 429,
                  metadata: { raw: 'upstream pool exhausted' },
                },
              }),
              { status: 429, headers: { 'content-type': 'application/json' } }
            )
          }
          if (body.model === 'google/gemma-4-26b-a4b-it:free') {
            // HTTP 200 carrying embedded 503 provider error
            return new Response(
              JSON.stringify({ error: { code: 503, message: 'Model overloaded' } }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            )
          }
          if (body.model === 'nvidia/nemotron-3.5-super-vl:free' && body.tools) {
            return new Response('Tool choice is not supported on this route', { status: 400 })
          }
          return new Response(
            JSON.stringify({
              choices: [{ message: { content: 'Recovered after retrying without tools.' } }],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }) as typeof fetch,
      })

      assert.equal(res1.model, 'nvidia/nemotron-3.5-super-vl:free')
      assert.equal(res1.fallbackUsed, true)
      assert.equal(res1.attemptedModels[0].status, 'RATE_LIMITED')
      assert.match(res1.attemptedModels[0].reason ?? '', /upstream pool exhausted/)
      assert.equal(res1.attemptedModels[1].httpStatus, 503)
      assert.ok(seenCalls.some((c) => c.model === 'nvidia/nemotron-3.5-super-vl:free' && c.hasTools))
      assert.ok(seenCalls.some((c) => c.model === 'nvidia/nemotron-3.5-super-vl:free' && !c.hasTools))

      // Tool follow-up HTTP 503 falls back to next model & verifies STAFF hides employee count in tool payload
      let toolPayloadObserved = ''
      const res2 = await askOpenRouterWithFallback({
        prompt: 'Check workspace totals',
        snapshot: { ...sampleSnapshot, userRole: 'STAFF', activeEmployeesCount: null },
        apiKey: 'test-key',
        retryDelayMs: 0,
        maxRetriesPerModel: 0,
        pricingMapOverride: new Map(),
        fetchImpl: (async (_url: any, init: any) => {
          const body = JSON.parse(init.body)
          const toolMsg = body.messages.find((m: any) => m.role === 'tool')
          if (body.model === 'google/gemma-4-31b-it:free') {
            if (toolMsg) {
              toolPayloadObserved = toolMsg.content
              return new Response('follow-up 503', { status: 503 })
            }
            return new Response(
              JSON.stringify({
                choices: [
                  {
                    message: {
                      content: null,
                      tool_calls: [
                        { id: 't1', function: { name: 'get_workspace_metrics', arguments: '{"focus":"all"}' } },
                      ],
                    },
                  },
                ],
              }),
              { status: 200 }
            )
          }
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'Handled by fallback after tool 503.' } }] }),
            { status: 200 }
          )
        }) as typeof fetch,
      })

      assert.equal(res2.model, 'google/gemma-4-26b-a4b-it:free')
      assert.equal(res2.fallbackUsed, true)
      assert.equal(res2.attemptedModels[0].httpStatus, 503)
      assert.equal(JSON.parse(toolPayloadObserved).activeEmployeesCount, null)
    })
  })
})
