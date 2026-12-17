import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import { UserRole } from '@prisma/client'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'ai-assistant-test-secret-key-at-least-32-bytes'

const {
  OPENROUTER_DEFAULT_PRIORITY_MODELS,
  askOpenRouterWithFallback,
  resolvePriorityModels,
} = await import('../src/lib/aiAssistant.js')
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

Object.assign(prismaMod.prisma, {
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

describe('OpenRouter AI Assistant Priority & Fallback', () => {
  it('enforces nvidia/nemotron-3.5-super-vl:free first followed by Gemma 4 models', () => {
    const ordered = resolvePriorityModels([
      'google/gemma-4-31b-it:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-26b-a4b-it:free',
    ])
    assert.deepEqual(ordered, [
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
    ])
    assert.deepEqual([...OPENROUTER_DEFAULT_PRIORITY_MODELS], ordered)
  })

  it('uses Nemotron primary when healthy and falls back cleanly on errors', async () => {
    const seenPrimary: string[] = []
    const primaryRes = await askOpenRouterWithFallback({
      prompt: 'Summarize stock alerts',
      snapshot: sampleSnapshot,
      apiKey: 'test-key',
      fetchImpl: (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        seenPrimary.push(body.model)
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Cold Brew is low stock (4 litre).' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }) as typeof fetch,
    })

    assert.deepEqual(seenPrimary, ['nvidia/nemotron-3.5-super-vl:free'])
    assert.equal(primaryRes.model, 'nvidia/nemotron-3.5-super-vl:free')
    assert.equal(primaryRes.fallbackUsed, false)
    assert.equal(primaryRes.provider, 'openrouter')

    // Simulate Nemotron 429 + Gemma-31B 503 -> Gemma-26B succeeds
    const seenFallback: string[] = []
    const fallbackRes = await askOpenRouterWithFallback({
      prompt: 'Summarize stock alerts',
      snapshot: sampleSnapshot,
      apiKey: 'test-key',
      fetchImpl: (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        seenFallback.push(body.model)
        if (body.model === 'nvidia/nemotron-3.5-super-vl:free') {
          return new Response('rate limited', { status: 429 })
        }
        if (body.model === 'google/gemma-4-31b-it:free') {
          return new Response('upstream busy', { status: 503 })
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Fallback answer from Gemma 26B.' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }) as typeof fetch,
    })

    assert.deepEqual(seenFallback, [
      'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-31b-it:free',
      'google/gemma-4-26b-a4b-it:free',
    ])
    assert.equal(fallbackRes.model, 'google/gemma-4-26b-a4b-it:free')
    assert.equal(fallbackRes.fallbackUsed, true)
    assert.equal(fallbackRes.provider, 'openrouter')
  })

  it('falls back deterministically without throwing when all 3 OpenRouter models fail', async () => {
    const res = await askOpenRouterWithFallback({
      prompt: 'Which products need restocking?',
      snapshot: sampleSnapshot,
      apiKey: 'test-key',
      fetchImpl: (async () => new Response('down', { status: 502 })) as typeof fetch,
    })

    assert.equal(res.provider, 'local-fallback')
    assert.equal(res.model, 'bizflow-deterministic-fallback')
    assert.equal(res.attemptedModels.length, 3)
    assert.match(res.reply, /Cold Brew/)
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
    })
  })
})
