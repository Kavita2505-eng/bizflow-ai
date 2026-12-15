import { Router } from 'express'
import {
  CustomerSegment,
  EmployeeStatus,
  OrderStatus,
  PlanTier,
} from '@prisma/client'
import { env } from '../config/env.js'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import { seedDatabase } from '../lib/seedDatabase.js'
import {
  roundMoney,
  serializeCustomer,
  serializeEmployee,
  serializeOrder,
  serializeProduct,
  serializePurchaseOrder,
  serializeSale,
  serializeSettings,
  serializeSupplier,
} from '../lib/serializers.js'

export const workspaceRouter = Router()

function mapOrderStatus(value: unknown): OrderStatus {
  if (value === 'Completed') return OrderStatus.Completed
  if (value === 'Processing') return OrderStatus.Processing
  return OrderStatus.Pending
}

function mapSegment(value: unknown): CustomerSegment {
  if (value === 'VIP') return CustomerSegment.VIP
  if (value === 'Returning') return CustomerSegment.Returning
  return CustomerSegment.New
}

function mapEmployeeStatus(value: unknown): EmployeeStatus {
  if (value === 'On Leave' || value === 'OnLeave') return EmployeeStatus.OnLeave
  return EmployeeStatus.Active
}

function mapPlanTier(value: unknown): PlanTier {
  if (value === 'Growth Pro' || value === 'GrowthPro') return PlanTier.GrowthPro
  if (value === 'Enterprise') return PlanTier.Enterprise
  return PlanTier.Starter
}

// Single bootstrap endpoint for initial workspace load
workspaceRouter.get(
  '/bootstrap',
  asyncHandler(async (_req, res) => {
    const [
      products,
      sales,
      suppliers,
      purchaseOrders,
      orders,
      customers,
      employees,
      settingsRow,
    ] = await Promise.all([
      prisma.product.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.sale.findMany({
        include: { items: true },
        orderBy: { soldAt: 'desc' },
      }),
      prisma.supplier.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.purchaseOrder.findMany({
        include: { items: true, receipts: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.order.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.customer.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.employee.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.businessSettings.findUnique({ where: { id: 1 } }),
    ])

    const settings =
      settingsRow ??
      (await prisma.businessSettings.create({
        data: { id: 1 },
      }))

    res.json({
      products: products.map(serializeProduct),
      sales: sales.map(serializeSale),
      suppliers: suppliers.map(serializeSupplier),
      purchaseOrders: purchaseOrders.map(serializePurchaseOrder),
      orders: orders.map(serializeOrder),
      customers: customers.map(serializeCustomer),
      employees: employees.map(serializeEmployee),
      settings: serializeSettings(settings),
    })
  })
)

// ORDERS
workspaceRouter.get(
  '/orders',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.order.findMany({ orderBy: { createdAt: 'desc' } })
    res.json(rows.map(serializeOrder))
  })
)

workspaceRouter.post(
  '/orders',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const customer =
      typeof body.customer === 'string' ? body.customer.trim() : ''
    const product =
      typeof body.product === 'string' ? body.product.trim() : ''
    const quantity = Number(body.quantity)
    const amount = Number(body.amount)
    const orderDate =
      typeof body.date === 'string' && body.date.trim()
        ? body.date.trim()
        : new Date().toISOString().slice(0, 10)

    if (!customer || !product) {
      throw new HttpError(400, 'Customer and product are required.')
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new HttpError(400, 'Quantity must be at least 1.')
    }
    if (!Number.isFinite(amount) || amount < 0) {
      throw new HttpError(400, 'Amount must be 0 or greater.')
    }

    const existing = await prisma.order.findMany({ select: { orderCode: true } })
    const nums = existing
      .map((o) => Number(o.orderCode.replace('#ORD-', '')))
      .filter((n) => Number.isFinite(n))
    const nextNum = nums.length > 0 ? Math.max(...nums) + 1 : 1024

    const created = await prisma.order.create({
      data: {
        orderCode: `#ORD-${nextNum}`,
        customer,
        product,
        quantity,
        amount: roundMoney(amount),
        status: mapOrderStatus(body.status),
        orderDate,
      },
    })
    res.status(201).json(serializeOrder(created))
  })
)

workspaceRouter.patch(
  '/orders/:id/status',
  asyncHandler(async (req, res) => {
    const rawId = decodeURIComponent(String(req.params.id))
    const existing = await prisma.order.findFirst({
      where: { OR: [{ id: rawId }, { orderCode: rawId }] },
    })
    if (!existing) throw new HttpError(404, 'Order not found.')

    const status = mapOrderStatus(
      (req.body as Record<string, unknown> | undefined)?.status
    )
    const updated = await prisma.order.update({
      where: { id: existing.id },
      data: { status },
    })
    res.json(serializeOrder(updated))
  })
)

workspaceRouter.delete(
  '/orders/:id',
  asyncHandler(async (req, res) => {
    const rawId = decodeURIComponent(String(req.params.id))
    const existing = await prisma.order.findFirst({
      where: { OR: [{ id: rawId }, { orderCode: rawId }] },
    })
    if (!existing) throw new HttpError(404, 'Order not found.')
    await prisma.order.delete({ where: { id: existing.id } })
    res.status(204).send()
  })
)

// CUSTOMERS
workspaceRouter.get(
  '/customers',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.customer.findMany({
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializeCustomer))
  })
)

workspaceRouter.post(
  '/customers',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const phone =
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : '+91 98000 00000'
    const ordersCount = Number(body.ordersCount ?? 0)
    const totalSpent = Number(body.totalSpent ?? 0)

    if (!name || !email) {
      throw new HttpError(400, 'Customer name and email are required.')
    }
    if (
      !Number.isFinite(ordersCount) ||
      ordersCount < 0 ||
      !Number.isFinite(totalSpent) ||
      totalSpent < 0
    ) {
      throw new HttpError(
        400,
        'Orders count and total spent must be non-negative numbers.'
      )
    }

    const created = await prisma.customer.create({
      data: {
        name,
        email,
        phone,
        segment: mapSegment(body.segment),
        ordersCount: Math.trunc(ordersCount),
        totalSpent: roundMoney(totalSpent),
      },
    })
    res.status(201).json(serializeCustomer(created))
  })
)

workspaceRouter.put(
  '/customers/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const phone =
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : '+91 98000 00000'
    const ordersCount = Number(body.ordersCount ?? 0)
    const totalSpent = Number(body.totalSpent ?? 0)

    if (!name || !email) {
      throw new HttpError(400, 'Customer name and email are required.')
    }

    const updated = await prisma.customer.update({
      where: { id },
      data: {
        name,
        email,
        phone,
        segment: mapSegment(body.segment),
        ordersCount: Math.max(0, Math.trunc(ordersCount)),
        totalSpent: Math.max(0, roundMoney(totalSpent)),
      },
    })
    res.json(serializeCustomer(updated))
  })
)

workspaceRouter.delete(
  '/customers/:id',
  asyncHandler(async (req, res) => {
    await prisma.customer.delete({ where: { id: String(req.params.id) } })
    res.status(204).send()
  })
)

// EMPLOYEES
workspaceRouter.get(
  '/employees',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.employee.findMany({
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializeEmployee))
  })
)

workspaceRouter.post(
  '/employees',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const role = typeof body.role === 'string' ? body.role.trim() : ''
    const department =
      typeof body.department === 'string' && body.department.trim()
        ? body.department.trim()
        : 'Operations'
    const email = typeof body.email === 'string' ? body.email.trim() : ''

    if (!name || !role || !email) {
      throw new HttpError(400, 'Name, role, and email are required.')
    }

    const created = await prisma.employee.create({
      data: {
        name,
        role,
        department,
        email,
        status: mapEmployeeStatus(body.status),
      },
    })
    res.status(201).json(serializeEmployee(created))
  })
)

workspaceRouter.put(
  '/employees/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const role = typeof body.role === 'string' ? body.role.trim() : ''
    const department =
      typeof body.department === 'string' && body.department.trim()
        ? body.department.trim()
        : 'Operations'
    const email = typeof body.email === 'string' ? body.email.trim() : ''

    if (!name || !role || !email) {
      throw new HttpError(400, 'Name, role, and email are required.')
    }

    const updated = await prisma.employee.update({
      where: { id },
      data: {
        name,
        role,
        department,
        email,
        status: mapEmployeeStatus(body.status),
      },
    })
    res.json(serializeEmployee(updated))
  })
)

workspaceRouter.delete(
  '/employees/:id',
  asyncHandler(async (req, res) => {
    await prisma.employee.delete({ where: { id: String(req.params.id) } })
    res.status(204).send()
  })
)

// SETTINGS
workspaceRouter.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings =
      (await prisma.businessSettings.findUnique({ where: { id: 1 } })) ??
      (await prisma.businessSettings.create({ data: { id: 1 } }))
    res.json(serializeSettings(settings))
  })
)

workspaceRouter.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const updated = await prisma.businessSettings.upsert({
      where: { id: 1 },
      update: {
        ...(typeof body.businessName === 'string'
          ? { businessName: body.businessName.trim() }
          : {}),
        ...(typeof body.adminName === 'string'
          ? { adminName: body.adminName.trim() }
          : {}),
        ...(typeof body.adminRole === 'string'
          ? { adminRole: body.adminRole.trim() }
          : {}),
        ...(typeof body.adminEmail === 'string'
          ? { adminEmail: body.adminEmail.trim() }
          : {}),
        ...(body.lowStockThreshold !== undefined
          ? {
              lowStockThreshold: Math.max(
                1,
                Math.trunc(Number(body.lowStockThreshold) || 10)
              ),
            }
          : {}),
        ...(typeof body.lowStockAlertsEnabled === 'boolean'
          ? { lowStockAlertsEnabled: body.lowStockAlertsEnabled }
          : {}),
        ...(typeof body.emailDigestEnabled === 'boolean'
          ? { emailDigestEnabled: body.emailDigestEnabled }
          : {}),
        ...(body.plan !== undefined ? { plan: mapPlanTier(body.plan) } : {}),
      },
      create: { id: 1 },
    })
    res.json(serializeSettings(updated))
  })
)

workspaceRouter.post(
  '/settings/reset',
  asyncHandler(async (_req, res) => {
    if (env.nodeEnv === 'production') {
      throw new HttpError(403, 'Demo data reset is disabled in production.')
    }

    await prisma.$transaction([
      prisma.saleItem.deleteMany(),
      prisma.sale.deleteMany(),
      prisma.purchaseReceipt.deleteMany(),
      prisma.purchaseOrderItem.deleteMany(),
      prisma.purchaseOrder.deleteMany(),
      prisma.order.deleteMany(),
      prisma.customer.deleteMany(),
      prisma.employee.deleteMany(),
      prisma.supplier.deleteMany(),
      prisma.product.deleteMany(),
      prisma.businessSettings.deleteMany(),
    ])

    await seedDatabase(prisma)

    const [
      products,
      sales,
      suppliers,
      purchaseOrders,
      orders,
      customers,
      employees,
      settings,
    ] = await Promise.all([
      prisma.product.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.sale.findMany({
        include: { items: true },
        orderBy: { soldAt: 'desc' },
      }),
      prisma.supplier.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.purchaseOrder.findMany({
        include: { items: true, receipts: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.order.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.customer.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.employee.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.businessSettings.findUniqueOrThrow({ where: { id: 1 } }),
    ])

    res.json({
      products: products.map(serializeProduct),
      sales: sales.map(serializeSale),
      suppliers: suppliers.map(serializeSupplier),
      purchaseOrders: purchaseOrders.map(serializePurchaseOrder),
      orders: orders.map(serializeOrder),
      customers: customers.map(serializeCustomer),
      employees: employees.map(serializeEmployee),
      settings: serializeSettings(settings),
    })
  })
)
