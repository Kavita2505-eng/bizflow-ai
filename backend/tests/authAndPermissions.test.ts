import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import { Prisma } from '@prisma/client'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'automated-test-jwt-secret-key-minimum-32-bytes'

interface MockBusiness {
  id: string
  name: string
  isActive: boolean
  nextSaleSeq: number
  nextPoSeq: number
  nextOrderSeq: number
}

interface MockUser {
  id: string
  businessId: string
  email: string
  name: string
  role: 'ADMIN' | 'STAFF'
  passwordHash: string
  tokenVersion: number
  createdAt: Date
}

interface MockProduct {
  id: string
  businessId: string
  name: string
  sku: string
  category: string
  price: number
  purchaseCost: number | null
  unit: 'piece' | 'kg' | 'litre'
  stock: number
  createdAt: Date
}

interface MockCustomer {
  id: string
  businessId: string
  name: string
  email: string
  phone: string
  segment: 'VIP' | 'Returning' | 'New'
  ordersCount: number
  totalSpent: number
  createdAt: Date
}

interface MockEmployee {
  id: string
  businessId: string
  name: string
  role: string
  department: string
  email: string
  status: 'Active' | 'OnLeave'
  createdAt: Date
}

interface MockOrder {
  id: string
  businessId: string
  orderCode: string
  customer: string
  product: string
  quantity: number
  amount: number
  status: 'Pending' | 'Processing' | 'Completed'
  orderDate: string
  createdAt: Date
}

const state = {
  businesses: [] as MockBusiness[],
  users: [] as MockUser[],
  products: [] as MockProduct[],
  customers: [] as MockCustomer[],
  employees: [] as MockEmployee[],
  orders: [] as MockOrder[],
  simulateP2002OnUserCreate: false,
}

function makePrismaMock() {
  const prismaMock = {
    appLog: {
      create: async ({ data }: { data: unknown }) => data,
    },
    aIUsageLog: {
      create: async ({ data }: { data: unknown }) => data,
    },
    business: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.businesses.find((b) => b.id === where.id) ?? null,
      create: async ({ data }: { data: { id?: string; name: string } }) => {
        const created: MockBusiness = {
          id: data.id ?? `biz_${state.businesses.length + 1}`,
          name: data.name,
          isActive: true,
          nextSaleSeq: 1001,
          nextPoSeq: 2001,
          nextOrderSeq: 1024,
        }
        state.businesses.push(created)
        return { ...created }
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string }
        data: { name?: string; nextOrderSeq?: { increment: number } }
      }) => {
        const b = state.businesses.find((x) => x.id === where.id)
        if (!b) throw new Error('Business not found')
        if (data.name) b.name = data.name
        if (data.nextOrderSeq?.increment) b.nextOrderSeq += data.nextOrderSeq.increment
        return { ...b }
      },
    },
    user: {
      count: async ({
        where,
      }: {
        where?: { businessId?: string; role?: 'ADMIN' | 'STAFF' }
      } = {}) =>
        state.users.filter(
          (u) =>
            (!where?.businessId || u.businessId === where.businessId) &&
            (!where?.role || u.role === where.role)
        ).length,
      findUnique: async ({
        where,
        include,
      }: {
        where: { id?: string; email?: string }
        include?: { business?: unknown }
      }) => {
        const found = state.users.find((u) =>
          where.id ? u.id === where.id : u.email === where.email
        )
        if (!found) return null
        if (!include?.business) return { ...found }
        const biz = state.businesses.find((b) => b.id === found.businessId) ?? null
        return { ...found, business: biz }
      },
      findFirst: async ({
        where,
        include,
      }: {
        where: { id?: string; businessId?: string }
        include?: { business?: unknown }
      }) => {
        const found = state.users.find(
          (u) =>
            (!where.id || u.id === where.id) &&
            (!where.businessId || u.businessId === where.businessId)
        )
        if (!found) return null
        if (!include?.business) return { ...found }
        const biz = state.businesses.find((b) => b.id === found.businessId) ?? null
        return { ...found, business: biz }
      },
      findMany: async ({ where }: { where?: { businessId?: string } }) =>
        state.users
          .filter((u) => !where?.businessId || u.businessId === where.businessId)
          .map((u) => ({
            ...u,
            business: state.businesses.find((b) => b.id === u.businessId) ?? null,
          })),
      create: async ({
        data,
        include,
      }: {
        data: {
          businessId: string
          email: string
          name: string
          role: 'ADMIN' | 'STAFF'
          passwordHash: string
        }
        include?: { business?: unknown }
      }) => {
        if (state.simulateP2002OnUserCreate) {
          state.simulateP2002OnUserCreate = false
          throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002',
            clientVersion: '6.19.0',
          })
        }
        if (state.users.some((u) => u.email === data.email)) {
          throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002',
            clientVersion: '6.19.0',
          })
        }
        const created: MockUser = {
          id: `user_${state.users.length + 1}`,
          businessId: data.businessId,
          email: data.email,
          name: data.name,
          role: data.role,
          passwordHash: data.passwordHash,
          tokenVersion: 0,
          createdAt: new Date(),
        }
        state.users.push(created)
        if (!include?.business) return { ...created }
        const biz = state.businesses.find((b) => b.id === created.businessId) ?? null
        return { ...created, business: biz }
      },
      update: async ({
        where,
        data,
        include,
      }: {
        where: { id: string }
        data: {
          role?: 'ADMIN' | 'STAFF'
          passwordHash?: string
          tokenVersion?: { increment: number }
        }
        include?: { business?: unknown }
      }) => {
        const found = state.users.find((u) => u.id === where.id)
        if (!found) {
          throw new Prisma.PrismaClientKnownRequestError('Record not found', {
            code: 'P2025',
            clientVersion: '6.19.0',
          })
        }
        if (data.role) found.role = data.role
        if (data.passwordHash) found.passwordHash = data.passwordHash
        if (data.tokenVersion?.increment) {
          found.tokenVersion += data.tokenVersion.increment
        }
        if (!include?.business) return { ...found }
        const biz = state.businesses.find((b) => b.id === found.businessId) ?? null
        return { ...found, business: biz }
      },
      deleteMany: async ({
        where,
      }: {
        where: { id: string; businessId?: string }
      }) => {
        const beforeCount = state.users.length
        state.users = state.users.filter(
          (u) =>
            !(
              u.id === where.id &&
              (!where.businessId || u.businessId === where.businessId)
            )
        )
        return { count: beforeCount - state.users.length }
      },
    },
    product: {
      findMany: async ({ where }: { where?: { businessId?: string } }) =>
        state.products
          .filter((p) => !where?.businessId || p.businessId === where.businessId)
          .map((p) => ({ ...p })),
      findUnique: async ({
        where,
      }: {
        where: { businessId_sku?: { businessId: string; sku: string } }
      }) =>
        state.products.find(
          (p) =>
            p.businessId === where.businessId_sku?.businessId &&
            p.sku === where.businessId_sku?.sku
        ) ?? null,
      findFirst: async ({
        where,
      }: {
        where: { id?: string; businessId?: string }
      }) =>
        state.products.find(
          (p) =>
            (!where.id || p.id === where.id) &&
            (!where.businessId || p.businessId === where.businessId)
        ) ?? null,
      create: async ({
        data,
      }: {
        data: Omit<MockProduct, 'id' | 'createdAt' | 'purchaseCost'> & {
          purchaseCost?: number
        }
      }) => {
        const created: MockProduct = {
          id: `prod_${state.products.length + 1}`,
          businessId: data.businessId,
          name: data.name,
          sku: data.sku,
          category: data.category,
          price: data.price,
          purchaseCost: data.purchaseCost ?? null,
          unit: data.unit,
          stock: data.stock,
          createdAt: new Date(),
        }
        state.products.push(created)
        return { ...created }
      },
      delete: async ({ where }: { where: { id: string } }) => {
        state.products = state.products.filter((p) => p.id !== where.id)
        return {}
      },
    },
    sale: {
      findMany: async () => [],
    },
    supplier: {
      findMany: async () => [],
      findFirst: async () => null,
    },
    purchaseOrder: {
      findMany: async () => [],
      findFirst: async () => null,
    },
    order: {
      findMany: async ({ where }: { where?: { businessId?: string } }) =>
        state.orders
          .filter((o) => !where?.businessId || o.businessId === where.businessId)
          .map((o) => ({ ...o })),
      findFirst: async ({
        where,
      }: {
        where: { businessId?: string; OR?: Array<{ id?: string; orderCode?: string }> }
      }) =>
        state.orders.find(
          (o) =>
            (!where.businessId || o.businessId === where.businessId) &&
            (!where.OR ||
              where.OR.some((c) => c.id === o.id || c.orderCode === o.orderCode))
        ) ?? null,
      create: async ({
        data,
      }: {
        data: Omit<MockOrder, 'id' | 'createdAt'>
      }) => {
        const created: MockOrder = {
          ...data,
          id: `ord_${state.orders.length + 1}`,
          createdAt: new Date(),
        }
        state.orders.push(created)
        return { ...created }
      },
    },
    customer: {
      findMany: async ({ where }: { where?: { businessId?: string } }) =>
        state.customers
          .filter((c) => !where?.businessId || c.businessId === where.businessId)
          .map((c) => ({ ...c })),
      findFirst: async () => null,
      create: async ({
        data,
      }: {
        data: Omit<MockCustomer, 'id' | 'createdAt'>
      }) => {
        const created: MockCustomer = {
          ...data,
          id: `cust_${state.customers.length + 1}`,
          createdAt: new Date(),
        }
        state.customers.push(created)
        return { ...created }
      },
    },
    employee: {
      findMany: async ({ where }: { where?: { businessId?: string } }) =>
        state.employees
          .filter((e) => !where?.businessId || e.businessId === where.businessId)
          .map((e) => ({ ...e })),
    },
    businessSettings: {
      findUnique: async ({ where }: { where: { businessId: string } }) => ({
        id: 1,
        businessId: where.businessId,
        businessName:
          state.businesses.find((b) => b.id === where.businessId)?.name ??
          'BizFlow Business',
        adminName: 'Primary Admin',
        adminRole: 'Administrator',
        adminEmail: 'admin@alpha.com',
        lowStockThreshold: 12,
        lowStockAlertsEnabled: true,
        emailDigestEnabled: true,
        plan: 'GrowthPro',
      }),
      create: async ({ data }: { data: { businessId: string; businessName?: string } }) => ({
        id: 1,
        businessId: data.businessId,
        businessName: data.businessName ?? 'BizFlow Business',
        adminName: 'Primary Admin',
        adminRole: 'Administrator',
        adminEmail: 'admin@alpha.com',
        lowStockThreshold: 10,
        lowStockAlertsEnabled: true,
        emailDigestEnabled: true,
        plan: 'Starter',
      }),
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(prismaMock),
  }
  return prismaMock
}

;(globalThis as unknown as { prisma?: unknown }).prisma = makePrismaMock()

const { hashPassword, verifyPassword, signAuthToken } = await import(
  '../src/lib/auth.js'
)
const { errorHandler } = await import('../src/lib/httpError.js')
const { requireAuth } = await import('../src/middleware/auth.js')
const { createAuthRouter } = await import('../src/routes/auth.js')
const { productsRouter } = await import('../src/routes/products.js')
const { purchasesRouter } = await import('../src/routes/purchases.js')
const { salesRouter } = await import('../src/routes/sales.js')
const { suppliersRouter } = await import('../src/routes/suppliers.js')
const { workspaceRouter } = await import('../src/routes/workspace.js')

let server: ReturnType<express.Express['listen']>
let baseUrl = ''

async function apiCall(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  })
  const text = await res.text()
  return {
    status: res.status,
    headers: res.headers,
    json: text ? (JSON.parse(text) as Record<string, unknown>) : null,
  }
}

describe('Team Accounts, RBAC, Multi-Tenant Isolation & Session Revocation', () => {
  before(async () => {
    const app = express()
    app.use(express.json())
    app.use(
      '/api/auth',
      createAuthRouter({
        loginIpMax: 4,
        loginAccountMax: 3,
        registerMax: 2,
      })
    )
    app.use('/api/products', requireAuth, productsRouter)
    app.use('/api/sales', requireAuth, salesRouter)
    app.use('/api/suppliers', requireAuth, suppliersRouter)
    app.use('/api/purchase-orders', requireAuth, purchasesRouter)
    app.use('/api', requireAuth, workspaceRouter)
    app.use(errorHandler)

    server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s))
    })
    const addr = server.address()
    assert.ok(addr && typeof addr === 'object')
    baseUrl = `http://127.0.0.1:${addr.port}/api`
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  })

  beforeEach(() => {
    const passHash = hashPassword('Password123!')
    state.simulateP2002OnUserCreate = false
    state.businesses = [
      {
        id: 'biz_a',
        name: 'Alpha Retail',
        isActive: true,
        nextSaleSeq: 1001,
        nextPoSeq: 2001,
        nextOrderSeq: 1024,
      },
      {
        id: 'biz_b',
        name: 'Beta Mart',
        isActive: true,
        nextSaleSeq: 1001,
        nextPoSeq: 2001,
        nextOrderSeq: 1024,
      },
    ]
    state.users = [
      {
        id: 'user_admin_a',
        businessId: 'biz_a',
        email: 'admin@alpha.com',
        name: 'Alpha Admin',
        role: 'ADMIN',
        passwordHash: passHash,
        tokenVersion: 0,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      },
      {
        id: 'user_staff_a',
        businessId: 'biz_a',
        email: 'staff@alpha.com',
        name: 'Alpha Staff',
        role: 'STAFF',
        passwordHash: passHash,
        tokenVersion: 0,
        createdAt: new Date('2026-01-02T00:00:00Z'),
      },
      {
        id: 'user_admin_b',
        businessId: 'biz_b',
        email: 'admin@beta.com',
        name: 'Beta Admin',
        role: 'ADMIN',
        passwordHash: passHash,
        tokenVersion: 0,
        createdAt: new Date('2026-01-03T00:00:00Z'),
      },
    ]
    state.products = [
      {
        id: 'prod_a1',
        businessId: 'biz_a',
        name: 'Alpha Rice',
        sku: 'SKU-A1',
        category: 'Grocery',
        price: 80,
        purchaseCost: 55,
        unit: 'kg',
        stock: 25,
        createdAt: new Date(),
      },
      {
        id: 'prod_b1',
        businessId: 'biz_b',
        name: 'Beta Secret Item',
        sku: 'SKU-B1',
        category: 'Secret',
        price: 500,
        purchaseCost: 300,
        unit: 'piece',
        stock: 15,
        createdAt: new Date(),
      },
    ]
    state.customers = [
      {
        id: 'cust_a1',
        businessId: 'biz_a',
        name: 'Alpha Customer',
        email: 'cust@alpha.com',
        phone: '9999999991',
        segment: 'New',
        ordersCount: 1,
        totalSpent: 80,
        createdAt: new Date(),
      },
      {
        id: 'cust_b1',
        businessId: 'biz_b',
        name: 'Beta Customer',
        email: 'cust@beta.com',
        phone: '9999999992',
        segment: 'VIP',
        ordersCount: 5,
        totalSpent: 2500,
        createdAt: new Date(),
      },
    ]
    state.employees = [
      {
        id: 'emp_a1',
        businessId: 'biz_a',
        name: 'Alpha Cashier',
        role: 'Cashier',
        department: 'Sales',
        email: 'cashier@alpha.com',
        status: 'Active',
        createdAt: new Date(),
      },
      {
        id: 'emp_b1',
        businessId: 'biz_b',
        name: 'Beta Manager',
        role: 'Manager',
        department: 'Ops',
        email: 'mgr@beta.com',
        status: 'Active',
        createdAt: new Date(),
      },
    ]
    state.orders = [
      {
        id: 'ord_a1',
        businessId: 'biz_a',
        orderCode: '#ORD-1024',
        customer: 'Alpha Customer',
        product: 'Alpha Rice',
        quantity: 2,
        amount: 160,
        status: 'Pending',
        orderDate: '2026-12-17',
        createdAt: new Date(),
      },
      {
        id: 'ord_b1',
        businessId: 'biz_b',
        orderCode: '#ORD-9001',
        customer: 'Beta Customer',
        product: 'Beta Secret Item',
        quantity: 1,
        amount: 500,
        status: 'Completed',
        orderDate: '2026-12-17',
        createdAt: new Date(),
      },
    ]
  })

  it('allows only ADMIN to list and create team accounts with forced businessId and hashed passwords', async () => {
    const adminToken = signAuthToken(state.users[0])
    const staffToken = signAuthToken(state.users[1])

    assert.equal((await apiCall('/auth/users')).status, 401)
    assert.equal((await apiCall('/auth/users', { token: staffToken })).status, 403)
    assert.equal(
      (
        await apiCall('/auth/users', {
          method: 'POST',
          token: staffToken,
          body: {
            name: 'Staff Attempt',
            email: 'attempt@alpha.com',
            password: 'Password123!',
            role: 'STAFF',
          },
        })
      ).status,
      403
    )

    const invalidRole = await apiCall('/auth/users', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Bad Role',
        email: 'badrole@alpha.com',
        password: 'Password123!',
        role: 'SUPERADMIN',
      },
    })
    assert.equal(invalidRole.status, 400)

    const created = await apiCall('/auth/users', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Meera Cashier',
        email: '  Meera@Alpha.COM ',
        password: 'StaffPassword123!',
        role: 'STAFF',
        businessId: 'biz_b',
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.json?.businessId, 'biz_a')
    assert.equal(created.json?.email, 'meera@alpha.com')
    assert.equal(created.json?.role, 'STAFF')
    assert.equal('passwordHash' in (created.json ?? {}), false)
    assert.equal('tokenVersion' in (created.json ?? {}), false)

    const stored = state.users.find((u) => u.email === 'meera@alpha.com')
    assert.ok(stored)
    assert.equal(stored.businessId, 'biz_a')
    assert.match(stored.passwordHash, /^[0-9a-f]{32}:[0-9a-f]{128}$/)
    assert.equal(verifyPassword('StaffPassword123!', stored.passwordHash), true)

    const list = await apiCall('/auth/users', { token: adminToken })
    assert.equal(list.status, 200)
    const rows = list.json as unknown as Array<Record<string, unknown>>
    assert.equal(rows.length, 3)
    assert.equal(rows.some((u) => u.email === 'meera@alpha.com'), true)
    assert.equal(rows.every((u) => u.businessId === 'biz_a'), true)
    assert.equal(rows.every((u) => !('passwordHash' in u)), true)
  })

  it('supports ADMIN role update, password reset, and user removal while revoking stale sessions', async () => {
    const adminToken = signAuthToken(state.users[0])
    const staffUser = state.users[1]
    const staffInitialToken = signAuthToken(staffUser)
    const adminBToken = signAuthToken(state.users[2])

    // STAFF cannot invoke role update, password reset, or delete
    assert.equal(
      (
        await apiCall(`/auth/users/${staffUser.id}/role`, {
          method: 'PATCH',
          token: staffInitialToken,
          body: { role: 'ADMIN' },
        })
      ).status,
      403
    )
    assert.equal(
      (
        await apiCall(`/auth/users/${staffUser.id}/reset-password`, {
          method: 'POST',
          token: staffInitialToken,
          body: { password: 'NewPassword123!' },
        })
      ).status,
      403
    )
    assert.equal(
      (
        await apiCall(`/auth/users/${staffUser.id}`, {
          method: 'DELETE',
          token: staffInitialToken,
        })
      ).status,
      403
    )

    // Cross-business admin cannot manage Alpha's users
    assert.equal(
      (
        await apiCall(`/auth/users/${staffUser.id}/role`, {
          method: 'PATCH',
          token: adminBToken,
          body: { role: 'ADMIN' },
        })
      ).status,
      404
    )
    assert.equal(
      (
        await apiCall(`/auth/users/${staffUser.id}/reset-password`, {
          method: 'POST',
          token: adminBToken,
          body: { password: 'NewPassword123!' },
        })
      ).status,
      404
    )
    assert.equal(
      (
        await apiCall(`/auth/users/${staffUser.id}`, {
          method: 'DELETE',
          token: adminBToken,
        })
      ).status,
      404
    )

    // Self-demotion and self-deletion are blocked
    assert.equal(
      (
        await apiCall('/auth/users/user_admin_a/role', {
          method: 'PATCH',
          token: adminToken,
          body: { role: 'STAFF' },
        })
      ).status,
      400
    )
    assert.equal(
      (
        await apiCall('/auth/users/user_admin_a', {
          method: 'DELETE',
          token: adminToken,
        })
      ).status,
      400
    )

    // Promote STAFF -> ADMIN revokes old token
    const promoted = await apiCall(`/auth/users/${staffUser.id}/role`, {
      method: 'PATCH',
      token: adminToken,
      body: { role: 'ADMIN' },
    })
    assert.equal(promoted.status, 200)
    assert.equal(promoted.json?.role, 'ADMIN')
    assert.equal((await apiCall('/auth/me', { token: staffInitialToken })).status, 401)

    const staffPromotedToken = signAuthToken(state.users[1])
    assert.equal((await apiCall('/auth/users', { token: staffPromotedToken })).status, 200)

    // Reset password revokes active promoted token and invalidates old password
    const resetRes = await apiCall(`/auth/users/${staffUser.id}/reset-password`, {
      method: 'POST',
      token: adminToken,
      body: { password: 'ResetPassword999!' },
    })
    assert.equal(resetRes.status, 200)
    assert.equal('passwordHash' in ((resetRes.json?.user as Record<string, unknown>) ?? {}), false)
    assert.equal((await apiCall('/auth/me', { token: staffPromotedToken })).status, 401)
    assert.equal(verifyPassword('Password123!', state.users[1].passwordHash), false)
    assert.equal(verifyPassword('ResetPassword999!', state.users[1].passwordHash), true)

    // Remove team member revokes any newly issued token too
    const freshStaffToken = signAuthToken(state.users[1])
    const deleted = await apiCall(`/auth/users/${staffUser.id}`, {
      method: 'DELETE',
      token: adminToken,
    })
    assert.equal(deleted.status, 204)
    assert.equal((await apiCall('/auth/me', { token: freshStaffToken })).status, 401)
  })

  it('blocks STAFF from ADMIN-only endpoints and other businesses while preserving permitted STAFF workflows', async () => {
    const staffToken = signAuthToken(state.users[1])
    const adminToken = signAuthToken(state.users[0])

    // Permitted STAFF workflows succeed and stay scoped to biz_a
    const bootstrap = await apiCall('/bootstrap', { token: staffToken })
    assert.equal(bootstrap.status, 200)
    assert.deepEqual(bootstrap.json?.employees, [])
    const settings = bootstrap.json?.settings as Record<string, unknown>
    assert.equal(settings.businessName, 'Alpha Retail')
    assert.equal(settings.lowStockThreshold, 12)
    assert.equal(settings.adminEmail, '')

    const products = await apiCall('/products', { token: staffToken })
    assert.equal(products.status, 200)
    assert.deepEqual(
      (products.json as unknown as Array<{ id: string }>).map((p) => p.id),
      ['prod_a1']
    )

    const createOrder = await apiCall('/orders', {
      method: 'POST',
      token: staffToken,
      body: {
        customer: 'Walk-in Buyer',
        product: 'Alpha Rice',
        quantity: 1,
        amount: 80,
      },
    })
    assert.equal(createOrder.status, 201)

    // STAFF is blocked from all ADMIN-only endpoints
    const adminEndpoints: Array<[string, string, unknown?]> = [
      ['GET', '/employees'],
      ['POST', '/employees', { name: 'E', role: 'R', email: 'e@alpha.com' }],
      ['PUT', '/employees/emp_a1', { name: 'E', role: 'R', email: 'e@alpha.com' }],
      ['DELETE', '/employees/emp_a1'],
      ['GET', '/settings'],
      ['PUT', '/settings', { businessName: 'Hijacked' }],
      ['POST', '/settings/reset'],
      ['DELETE', '/products/prod_a1'],
      ['DELETE', '/orders/ord_a1'],
      ['DELETE', '/customers/cust_a1'],
      ['DELETE', '/suppliers/sup_a1'],
      ['DELETE', '/purchase-orders/po_a1'],
    ]
    for (const [method, endpoint, body] of adminEndpoints) {
      const res = await apiCall(endpoint, { method, token: staffToken, body })
      assert.equal(res.status, 403, `Expected 403 for ${method} ${endpoint}`)
    }

    // Cross-business access & tampered JWT rejection
    assert.equal(
      (await apiCall('/products/prod_b1', { method: 'DELETE', token: adminToken })).status,
      404
    )
    const tamperedToken = signAuthToken({ ...state.users[1], businessId: 'biz_b' })
    assert.equal((await apiCall('/products', { token: tamperedToken })).status, 401)

    // Explicit logout revokes session token
    assert.equal((await apiCall('/auth/logout', { method: 'POST', token: staffToken })).status, 200)
    assert.equal((await apiCall('/products', { token: staffToken })).status, 401)
  })

  it('enforces duplicate email handling across same-business, cross-business, and race P2002', async () => {
    const adminAToken = signAuthToken(state.users[0])
    const adminBToken = signAuthToken(state.users[2])

    const sameBizDup = await apiCall('/auth/users', {
      method: 'POST',
      token: adminAToken,
      body: {
        name: 'Dup Alpha',
        email: 'STAFF@Alpha.com',
        password: 'Password123!',
        role: 'STAFF',
      },
    })
    assert.equal(sameBizDup.status, 409)
    assert.match(String(sameBizDup.json?.error), /already exists in your business/i)

    const crossBizDup = await apiCall('/auth/users', {
      method: 'POST',
      token: adminBToken,
      body: {
        name: 'Cross Biz',
        email: 'staff@alpha.com',
        password: 'Password123!',
        role: 'STAFF',
      },
    })
    assert.equal(crossBizDup.status, 409)
    assert.match(String(crossBizDup.json?.error), /another BizFlow workspace/i)

    state.simulateP2002OnUserCreate = true
    const raceDup = await apiCall('/auth/users', {
      method: 'POST',
      token: adminAToken,
      body: {
        name: 'Race Dup',
        email: 'race@alpha.com',
        password: 'Password123!',
        role: 'STAFF',
      },
    })
    assert.equal(raceDup.status, 409)
  })

  it('enforces rate limiting on login and registration endpoints', async () => {
    // Registration limit is 2 in test router
    const r1 = await apiCall('/auth/register', {
      method: 'POST',
      body: {
        businessName: 'Gamma Shop',
        name: 'Gamma Owner',
        email: 'gamma@shop.com',
        password: 'Password123!',
      },
    })
    assert.equal(r1.status, 201)

    const r2 = await apiCall('/auth/register', {
      method: 'POST',
      body: {
        businessName: 'Delta Shop',
        name: 'Delta Owner',
        email: 'delta@shop.com',
        password: 'Password123!',
      },
    })
    assert.equal(r2.status, 201)

    const r3 = await apiCall('/auth/register', {
      method: 'POST',
      body: {
        businessName: 'Epsilon Shop',
        name: 'Epsilon Owner',
        email: 'epsilon@shop.com',
        password: 'Password123!',
      },
    })
    assert.equal(r3.status, 429)
    assert.ok(r3.headers.get('retry-after'))

    // Per-account login limit is 3 in test router
    for (let i = 0; i < 3; i += 1) {
      const attempt = await apiCall('/auth/login', {
        method: 'POST',
        body: { email: 'admin@alpha.com', password: 'WrongPassword!' },
      })
      assert.equal(attempt.status, 401)
    }
    const throttled = await apiCall('/auth/login', {
      method: 'POST',
      body: { email: 'admin@alpha.com', password: 'Password123!' },
    })
    assert.equal(throttled.status, 429)
    assert.ok(throttled.headers.get('retry-after'))
  })
})
