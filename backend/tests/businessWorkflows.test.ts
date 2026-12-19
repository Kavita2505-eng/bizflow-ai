import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import { Prisma } from '@prisma/client'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'workflow-integration-test-secret-key-32-bytes'

let idSeq = 1
const nid = (prefix: string) => `${prefix}_${idSeq++}`

const store = {
  businesses: [] as any[],
  users: [] as any[],
  settings: [] as any[],
  products: [] as any[],
  sales: [] as any[],
  suppliers: [] as any[],
  purchaseOrders: [] as any[],
  orders: [] as any[],
  customers: [] as any[],
  employees: [] as any[],
}

function pError(code: string, message: string) {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: '6.19.0',
  })
}

const mockPrisma: any = {
  appLog: {
    create: async ({ data }: any) => data,
  },
  aIUsageLog: {
    create: async ({ data }: any) => data,
  },
  business: {
    findUnique: async ({ where }: any) =>
      store.businesses.find((b) => b.id === where.id) ?? null,
    update: async ({ where, data }: any) => {
      const b = store.businesses.find((x) => x.id === where.id)
      if (!b) throw pError('P2025', 'Business not found')
      if (data.name !== undefined) b.name = data.name
      if (data.nextSaleSeq?.increment) b.nextSaleSeq += data.nextSaleSeq.increment
      if (data.nextPoSeq?.increment) b.nextPoSeq += data.nextPoSeq.increment
      if (data.nextOrderSeq?.increment) b.nextOrderSeq += data.nextOrderSeq.increment
      return { ...b }
    },
  },
  businessSettings: {
    findUnique: async ({ where }: any) =>
      store.settings.find((s) => s.businessId === where.businessId) ?? null,
    upsert: async ({ where, update, create }: any) => {
      const existing = store.settings.find((s) => s.businessId === where.businessId)
      if (existing) {
        Object.assign(existing, update)
        return { ...existing }
      }
      const created = {
        id: store.settings.length + 1,
        businessId: create.businessId,
        businessName: create.businessName ?? 'BizFlow Retail Pvt. Ltd.',
        adminName: 'Admin',
        adminRole: 'Administrator',
        adminEmail: 'admin@biz.test',
        lowStockThreshold: 10,
        lowStockAlertsEnabled: true,
        emailDigestEnabled: true,
        plan: 'Starter',
      }
      store.settings.push(created)
      return { ...created }
    },
  },
  user: {
    findUnique: async ({ where, include }: any) => {
      const u = store.users.find((x) =>
        where.id ? x.id === where.id : x.email === where.email
      )
      if (!u) return null
      if (!include?.business) return { ...u }
      return {
        ...u,
        business: store.businesses.find((b) => b.id === u.businessId) ?? null,
      }
    },
  },
  product: {
    findMany: async ({ where }: any = {}) =>
      store.products
        .filter((p) => {
          if (where?.businessId && p.businessId !== where.businessId) return false
          if (where?.id?.in && !where.id.in.includes(p.id)) return false
          return true
        })
        .map((p) => ({ ...p })),
    findUnique: async ({ where }: any) =>
      where.businessId_sku
        ? store.products.find(
            (p) =>
              p.businessId === where.businessId_sku.businessId &&
              p.sku === where.businessId_sku.sku
          ) ?? null
        : null,
    findFirst: async ({ where }: any) =>
      store.products.find((p) => {
        if (where.id && p.id !== where.id) return false
        if (where.businessId && p.businessId !== where.businessId) return false
        if (where.sku && p.sku !== where.sku) return false
        if (where.NOT?.id && p.id === where.NOT.id) return false
        return true
      }) ?? null,
    create: async ({ data }: any) => {
      const created = {
        id: nid('prod'),
        purchaseCost: null,
        ...data,
        createdAt: new Date(),
      }
      store.products.unshift(created)
      return { ...created }
    },
    update: async ({ where, data }: any) => {
      const found = store.products.find(
        (p) =>
          p.id === where.id &&
          (!where.businessId || p.businessId === where.businessId)
      )
      if (!found) throw pError('P2025', 'Product not found')
      if (where.stock?.gte !== undefined && found.stock < where.stock.gte) {
        throw pError('P2025', 'Insufficient stock')
      }
      if (data.stock?.decrement) found.stock -= data.stock.decrement
      else if (data.stock?.increment) found.stock += data.stock.increment
      else if (data.stock !== undefined) found.stock = data.stock
      for (const k of ['name', 'sku', 'category', 'unit', 'price', 'purchaseCost']) {
        if (data[k] !== undefined) found[k] = data[k]
      }
      return { ...found }
    },
    delete: async ({ where }: any) => {
      store.products = store.products.filter((p) => p.id !== where.id)
      return {}
    },
  },
  sale: {
    findMany: async ({ where }: any = {}) =>
      store.sales
        .filter((s) => !where?.businessId || s.businessId === where.businessId)
        .map((s) => ({ ...s, items: [...s.items] })),
    findUnique: async ({ where }: any) =>
      where.businessId_requestToken
        ? store.sales.find(
            (s) =>
              s.businessId === where.businessId_requestToken.businessId &&
              s.requestToken === where.businessId_requestToken.requestToken
          ) ?? null
        : null,
    create: async ({ data }: any) => {
      const id = nid('sale')
      const created = {
        id,
        ...data,
        soldAt: new Date(),
        items: (data.items?.create ?? []).map((i: any) => ({
          ...i,
          id: nid('sitem'),
          saleId: id,
        })),
      }
      store.sales.unshift(created)
      return { ...created, items: [...created.items] }
    },
  },
  supplier: {
    findMany: async ({ where }: any = {}) =>
      store.suppliers
        .filter((s) => !where?.businessId || s.businessId === where.businessId)
        .map((s) => ({ ...s })),
    findFirst: async ({ where }: any) =>
      store.suppliers.find(
        (s) =>
          (!where.id || s.id === where.id) &&
          (!where.businessId || s.businessId === where.businessId)
      ) ?? null,
    create: async ({ data }: any) => {
      const created = { id: nid('sup'), ...data }
      store.suppliers.unshift(created)
      return { ...created }
    },
    update: async ({ where, data }: any) => {
      const s = store.suppliers.find((x) => x.id === where.id)
      if (!s) throw pError('P2025', 'Supplier not found')
      Object.assign(s, data)
      return { ...s }
    },
    delete: async ({ where }: any) => {
      store.suppliers = store.suppliers.filter((s) => s.id !== where.id)
      return {}
    },
  },
  purchaseOrder: {
    findMany: async ({ where }: any = {}) =>
      store.purchaseOrders
        .filter((po) => !where?.businessId || po.businessId === where.businessId)
        .map((po) => ({ ...po, items: [...po.items], receipts: [...po.receipts] })),
    findFirst: async ({ where }: any) =>
      store.purchaseOrders.find(
        (po) =>
          (!where.businessId || po.businessId === where.businessId) &&
          (!where.OR ||
            where.OR.some((c: any) => c.id === po.id || c.poCode === po.poCode))
      ) ?? null,
    create: async ({ data }: any) => {
      const poId = nid('po')
      const created = {
        id: poId,
        ...data,
        orderDate: new Date(),
        items: (data.items?.create ?? []).map((i: any) => ({
          ...i,
          id: nid('poitem'),
          purchaseOrderId: poId,
        })),
        receipts: [],
      }
      store.purchaseOrders.unshift(created)
      return { ...created, items: [...created.items], receipts: [] }
    },
    update: async ({ where, data }: any) => {
      const po = store.purchaseOrders.find(
        (x) =>
          x.id === where.id &&
          (!where.businessId || x.businessId === where.businessId)
      )
      if (!po) throw pError('P2025', 'PO not found')
      Object.assign(po, data)
      return { ...po, items: [...po.items], receipts: [...po.receipts] }
    },
    delete: async ({ where }: any) => {
      store.purchaseOrders = store.purchaseOrders.filter((po) => po.id !== where.id)
      return {}
    },
  },
  purchaseReceipt: {
    create: async ({ data }: any) => {
      const po = store.purchaseOrders.find((x) => x.id === data.purchaseOrderId)
      if (po?.receipts.some((r: any) => r.receiptToken === data.receiptToken)) {
        throw pError('P2002', 'Duplicate receiptToken')
      }
      const created = { id: nid('rcpt'), ...data, receivedAt: new Date() }
      po?.receipts.push(created)
      return { ...created }
    },
  },
  purchaseOrderItem: {
    update: async ({ where, data }: any) => {
      for (const po of store.purchaseOrders) {
        const item = po.items.find((i: any) => i.id === where.id)
        if (item) {
          Object.assign(item, data)
          return { ...item }
        }
      }
      throw pError('P2025', 'PO item not found')
    },
  },
  customer: {
    findMany: async ({ where }: any = {}) =>
      store.customers
        .filter((c) => {
          if (where?.businessId && c.businessId !== where.businessId) return false
          if (where?.name?.equals) {
            return c.name.toLowerCase() === String(where.name.equals).toLowerCase()
          }
          return true
        })
        .map((c) => ({ ...c })),
    findFirst: async ({ where }: any) =>
      store.customers.find((c) => {
        if (where.id && c.id !== where.id) return false
        if (where.businessId && c.businessId !== where.businessId) return false
        if (where.NOT?.id && c.id === where.NOT.id) return false
        if (where.email?.equals) {
          return c.email.toLowerCase() === String(where.email.equals).toLowerCase()
        }
        return true
      }) ?? null,
    create: async ({ data }: any) => {
      const created = { id: nid('cust'), ...data }
      store.customers.unshift(created)
      return { ...created }
    },
    update: async ({ where, data }: any) => {
      const c = store.customers.find(
        (x) =>
          x.id === where.id &&
          (!where.businessId || x.businessId === where.businessId)
      )
      if (!c) throw pError('P2025', 'Customer not found')
      if (data.ordersCount?.increment) c.ordersCount += data.ordersCount.increment
      else if (data.ordersCount !== undefined) c.ordersCount = data.ordersCount
      if (data.totalSpent?.increment) c.totalSpent += data.totalSpent.increment
      else if (data.totalSpent !== undefined) c.totalSpent = data.totalSpent
      for (const k of ['name', 'email', 'phone', 'segment']) {
        if (data[k] !== undefined) c[k] = data[k]
      }
      return { ...c }
    },
    delete: async ({ where }: any) => {
      store.customers = store.customers.filter((c) => c.id !== where.id)
      return {}
    },
  },
  order: {
    findMany: async ({ where }: any = {}) =>
      store.orders.filter((o) => !where?.businessId || o.businessId === where.businessId),
    findFirst: async ({ where }: any) =>
      store.orders.find(
        (o) =>
          (!where.businessId || o.businessId === where.businessId) &&
          (!where.OR ||
            where.OR.some((c: any) => c.id === o.id || c.orderCode === o.orderCode))
      ) ?? null,
    create: async ({ data }: any) => {
      const created = { id: nid('ord'), ...data }
      store.orders.unshift(created)
      return { ...created }
    },
    update: async ({ where, data }: any) => {
      const o = store.orders.find((x) => x.id === where.id)
      if (!o) throw pError('P2025', 'Order not found')
      Object.assign(o, data)
      return { ...o }
    },
    delete: async ({ where }: any) => {
      store.orders = store.orders.filter((o) => o.id !== where.id)
      return {}
    },
  },
  employee: {
    findMany: async ({ where }: any = {}) =>
      store.employees.filter((e) => !where?.businessId || e.businessId === where.businessId),
    findFirst: async ({ where }: any) =>
      store.employees.find(
        (e) =>
          (!where.id || e.id === where.id) &&
          (!where.businessId || e.businessId === where.businessId)
      ) ?? null,
    create: async ({ data }: any) => {
      const created = { id: nid('emp'), ...data }
      store.employees.unshift(created)
      return { ...created }
    },
    update: async ({ where, data }: any) => {
      const e = store.employees.find((x) => x.id === where.id)
      if (!e) throw pError('P2025', 'Employee not found')
      Object.assign(e, data)
      return { ...e }
    },
    delete: async ({ where }: any) => {
      store.employees = store.employees.filter((e) => e.id !== where.id)
      return {}
    },
  },
  $transaction: async (input: any) => {
    if (Array.isArray(input)) return Promise.all(input)
    return input(mockPrisma)
  },
}

;(globalThis as any).prisma = mockPrisma

const { hashPassword, signAuthToken } = await import('../src/lib/auth.js')
const { errorHandler } = await import('../src/lib/httpError.js')
const { requireAuth } = await import('../src/middleware/auth.js')
const { authRouter } = await import('../src/routes/auth.js')
const { productsRouter } = await import('../src/routes/products.js')
const { purchasesRouter } = await import('../src/routes/purchases.js')
const { salesRouter } = await import('../src/routes/sales.js')
const { suppliersRouter } = await import('../src/routes/suppliers.js')
const { workspaceRouter } = await import('../src/routes/workspace.js')

let server: ReturnType<express.Express['listen']>
let baseUrl = ''

async function call(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  })
  const text = await res.text()
  return { status: res.status, json: text ? JSON.parse(text) : null }
}

describe('Business Workflows: Inventory, POS, Purchases, Customers & Settings', () => {
  before(async () => {
    const app = express()
    app.use(express.json())
    app.use('/api/auth', authRouter)
    app.use('/api/products', requireAuth, productsRouter)
    app.use('/api/sales', requireAuth, salesRouter)
    app.use('/api/suppliers', requireAuth, suppliersRouter)
    app.use('/api/purchase-orders', requireAuth, purchasesRouter)
    app.use('/api', requireAuth, workspaceRouter)
    app.use(errorHandler)

    server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s))
    })
    const addr = server.address() as { port: number }
    baseUrl = `http://127.0.0.1:${addr.port}/api`
  })

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  })

  beforeEach(() => {
    const pw = hashPassword('WorkflowPass123!')
    store.businesses = [
      { id: 'biz_1', name: 'Original Biz', isActive: true, nextSaleSeq: 1001, nextPoSeq: 2001, nextOrderSeq: 1 },
      { id: 'biz_2', name: 'Other Biz', isActive: true, nextSaleSeq: 1001, nextPoSeq: 2001, nextOrderSeq: 1 },
    ]
    store.users = [
      { id: 'u_admin1', businessId: 'biz_1', email: 'admin@biz1.test', name: 'Admin 1', role: 'ADMIN', passwordHash: pw, tokenVersion: 0 },
      { id: 'u_staff1', businessId: 'biz_1', email: 'staff@biz1.test', name: 'Staff 1', role: 'STAFF', passwordHash: pw, tokenVersion: 0 },
      { id: 'u_admin2', businessId: 'biz_2', email: 'admin@biz2.test', name: 'Admin 2', role: 'ADMIN', passwordHash: pw, tokenVersion: 0 },
    ]
    store.settings = [
      { id: 1, businessId: 'biz_1', businessName: 'Original Biz', adminName: 'Admin 1', adminRole: 'Administrator', adminEmail: 'admin@biz1.test', lowStockThreshold: 10, lowStockAlertsEnabled: true, emailDigestEnabled: true, plan: 'Starter' },
    ]
    store.products = []
    store.sales = []
    store.suppliers = []
    store.purchaseOrders = []
    store.orders = []
    store.customers = []
    store.employees = []
  })

  it('handles inventory CRUD, custom categories, Rice kg enforcement, and decimal prices', async () => {
    const admin = signAuthToken(store.users[0])
    const staff = signAuthToken(store.users[1])

    const rice = await call('/products', {
      method: 'POST',
      token: staff,
      body: { name: 'Rice', sku: 'SKU:RICE001', category: 'Organic Grains', unit: 'piece', price: 65.5, stock: 25.5 },
    })
    assert.equal(rice.status, 201)
    assert.equal(rice.json.unit, 'kg')
    assert.equal(rice.json.category, 'Organic Grains')
    assert.equal(rice.json.price, 65.5)

    const dupSku = await call('/products', {
      method: 'POST',
      token: staff,
      body: { name: 'Rice Duplicate', sku: 'sku:rice001', category: 'Grocery', price: 50, stock: 10 },
    })
    assert.equal(dupSku.status, 409)

    assert.equal((await call(`/products/${rice.json.id}`, { method: 'DELETE', token: staff })).status, 403)
    assert.equal((await call(`/products/${rice.json.id}`, { method: 'DELETE', token: admin })).status, 204)
  })

  it('executes POS checkout atomically, prevents overselling, and updates customer stats', async () => {
    const admin = signAuthToken(store.users[0])
    const staff = signAuthToken(store.users[1])

    const prod = await call('/products', {
      method: 'POST',
      token: admin,
      body: { name: 'Cold Brew', sku: 'SKU-BEV-1', category: 'Beverage', unit: 'litre', price: 150, stock: 5 },
    })
    const cust = await call('/customers', {
      method: 'POST',
      token: staff,
      body: { name: 'Priya Buyer', email: 'Priya@Buyer.TEST', phone: '999', segment: 'New' },
    })
    assert.equal(cust.status, 201)
    assert.equal(cust.json.email, 'priya@buyer.test')

    // Case-insensitive duplicate customer email rejected
    const dupCust = await call('/customers', {
      method: 'POST',
      token: staff,
      body: { name: 'Priya Dup', email: 'priya@buyer.test', phone: '888', segment: 'New' },
    })
    assert.equal(dupCust.status, 409)

    // Oversell rejected
    assert.equal(
      (
        await call('/sales', {
          method: 'POST',
          token: staff,
          body: { items: [{ productId: prod.json.id, quantity: 6 }], paymentMethod: 'Cash' },
        })
      ).status,
      409
    )

    // Valid checkout with idempotency token
    const sale = await call('/sales', {
      method: 'POST',
      token: staff,
      body: {
        items: [{ productId: prod.json.id, quantity: 2 }],
        paymentMethod: 'Card',
        paymentReference: '**** 4242',
        customerId: cust.json.id,
        requestToken: 'req_1',
      },
    })
    assert.equal(sale.status, 201)
    assert.equal(sale.json.id, '#SALE-1001')
    assert.equal(sale.json.totalAmount, 300)
    assert.equal(sale.json.paymentStatus, 'Recorded (Unverified — No Gateway)')
    assert.equal(sale.json.updatedCustomer.ordersCount, 1)
    assert.equal(sale.json.updatedCustomer.totalSpent, 300)

    // Duplicate requestToken blocked
    assert.equal(
      (
        await call('/sales', {
          method: 'POST',
          token: staff,
          body: {
            items: [{ productId: prod.json.id, quantity: 1 }],
            paymentMethod: 'Cash',
            requestToken: 'req_1',
          },
        })
      ).status,
      409
    )

    const prods = await call('/products', { token: staff })
    assert.equal(prods.json[0].stock, 3)
  })

  it('handles supplier & purchase receiving without overwriting selling price, and syncs businessName in settings', async () => {
    const admin = signAuthToken(store.users[0])

    const prod = await call('/products', {
      method: 'POST',
      token: admin,
      body: { name: 'Olive Oil', sku: 'SKU-OIL-1', category: 'Grocery', unit: 'litre', price: 500, stock: 2 },
    })
    const sup = await call('/suppliers', {
      method: 'POST',
      token: admin,
      body: { name: 'Med Oils', phone: '12345', email: 'med@oils.test', address: 'Pune' },
    })
    const po = await call('/purchase-orders', {
      method: 'POST',
      token: admin,
      body: {
        supplierId: sup.json.id,
        status: 'Ordered',
        paymentStatus: 'Unpaid',
        items: [{ productId: prod.json.id, unit: 'litre', orderedQty: 8, purchasePrice: 310 }],
      },
    })
    assert.equal(po.status, 201)
    assert.equal(po.json.id, '#PO-2001')

    const r1 = await call(`/purchase-orders/${encodeURIComponent(po.json.id)}/receive`, {
      method: 'POST',
      token: admin,
      body: { receiptToken: 'rcpt_a', quantities: [{ productId: prod.json.id, receiveQty: 3 }] },
    })
    assert.equal(r1.status, 200)
    assert.equal(r1.json.purchaseOrder.status, 'Partially Received')

    // Duplicate receiptToken rejected
    assert.equal(
      (
        await call(`/purchase-orders/${encodeURIComponent(po.json.id)}/receive`, {
          method: 'POST',
          token: admin,
          body: { receiptToken: 'rcpt_a', quantities: [{ productId: prod.json.id, receiveQty: 1 }] },
        })
      ).status,
      409
    )

    const r2 = await call(`/purchase-orders/${encodeURIComponent(po.json.id)}/receive`, {
      method: 'POST',
      token: admin,
      body: { receiptToken: 'rcpt_b', quantities: [{ productId: prod.json.id, receiveQty: 5 }] },
    })
    assert.equal(r2.status, 200)
    assert.equal(r2.json.purchaseOrder.status, 'Received')

    const prods = await call('/products', { token: admin })
    assert.equal(prods.json[0].stock, 10)
    assert.equal(prods.json[0].price, 500)
    assert.equal(prods.json[0].purchaseCost, 310)

    // Updating businessName in settings syncs Business.name returned by /auth/me
    const updatedSet = await call('/settings', {
      method: 'PUT',
      token: admin,
      body: { businessName: 'Renamed Retail Co.', lowStockThreshold: 15 },
    })
    assert.equal(updatedSet.status, 200)
    assert.equal(updatedSet.json.businessName, 'Renamed Retail Co.')
    const me = await call('/auth/me', { token: admin })
    assert.equal(me.status, 200)
    assert.equal(me.json.user.businessName, 'Renamed Retail Co.')
  })

  it('generates sequential ODR-0001+ order IDs and rejects values exceeding 7 digits (9,999,999)', async () => {
    const admin = signAuthToken(store.users[0])

    const o1 = await call('/orders', {
      method: 'POST',
      token: admin,
      body: { customer: 'Rohan Mehta', product: 'Rice 5kg', quantity: 2, amount: 450, status: 'Pending' },
    })
    assert.equal(o1.status, 201)
    assert.equal(o1.json.id, 'ODR-0001')

    const o2 = await call('/orders', {
      method: 'POST',
      token: admin,
      body: { customer: 'Meera Kapoor', product: 'Olive Oil', quantity: 1, amount: 900, status: 'Processing' },
    })
    assert.equal(o2.status, 201)
    assert.equal(o2.json.id, 'ODR-0002')

    const overAmount = await call('/orders', {
      method: 'POST',
      token: admin,
      body: { customer: 'Bad Order', product: 'Gold', quantity: 1, amount: 10_000_000 },
    })
    assert.equal(overAmount.status, 400)
    assert.match(overAmount.json.error, /99,99,999|9,999,999/)

    const overPriceProduct = await call('/products', {
      method: 'POST',
      token: admin,
      body: { name: 'Luxury Item', sku: 'SKU-LUX-1', category: 'Other', price: 12_500_000, stock: 5 },
    })
    assert.equal(overPriceProduct.status, 400)

    const negQtyOrder = await call('/orders', {
      method: 'POST',
      token: admin,
      body: { customer: 'Neg Order', product: 'Soap', quantity: -3, amount: 100 },
    })
    assert.equal(negQtyOrder.status, 400)

    // Verify centralized errorHandler hides raw PostgreSQL connection details
    const errRes = await new Promise<{ status: number; body: any }>((resolve) => {
      const mockRes: any = {
        statusCode: 200,
        status(code: number) {
          this.statusCode = code
          return this
        },
        json(payload: any) {
          resolve({ status: this.statusCode, body: payload })
          return this
        },
      }
      errorHandler(
        new Prisma.PrismaClientKnownRequestError('postgresql://user:secret@host/db ECONNREFUSED', {
          code: 'P1001',
          clientVersion: '6.19.3',
        }),
        { method: 'GET', originalUrl: '/api/orders' } as any,
        mockRes,
        () => undefined
      )
    })
    assert.equal(errRes.status, 503)
    assert.equal(errRes.body.error, 'Unable to connect right now. Please try again.')
    assert.ok(!JSON.stringify(errRes.body).includes('postgresql://'))
  })
})
