import { Router } from 'express'
import {
  CustomerSegment,
  EmployeeStatus,
  OrderStatus,
  PlanTier,
  Prisma,
  UserRole,
} from '@prisma/client'
import { env } from '../config/env.js'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { logAppEvent } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import { seedDatabase } from '../lib/seedDatabase.js'
import {
  formatOrderCode,
  MAX_NUMERIC_VALUE,
  parseValidatedNumber,
} from '../lib/validation.js'
import {
  type AuthenticatedRequest,
  requireBusinessId,
  requireRole,
} from '../middleware/auth.js'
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

// Single bootstrap endpoint for initial workspace load (strictly scoped by authenticated businessId)
workspaceRouter.get(
  '/bootstrap',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const businessId = requireBusinessId(req)
    const isAdmin = req.user?.role === UserRole.ADMIN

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
      prisma.product.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.sale.findMany({
        where: { businessId },
        include: { items: true },
        orderBy: { soldAt: 'desc' },
      }),
      prisma.supplier.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.purchaseOrder.findMany({
        where: { businessId },
        include: { items: true, receipts: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.order.findMany({
        where: { businessId },
        orderBy: [{ createdAt: 'desc' }, { orderCode: 'desc' }],
      }),
      prisma.customer.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
      }),
      isAdmin
        ? prisma.employee.findMany({
            where: { businessId },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      prisma.businessSettings.findUnique({ where: { businessId } }),
    ])

    const settings =
      settingsRow ??
      (await prisma.businessSettings.create({
        data: {
          businessId,
          businessName: req.user?.businessName ?? 'BizFlow Retail Pvt. Ltd.',
        },
      }))

    res.json({
      products: products.map(serializeProduct),
      sales: sales.map(serializeSale),
      suppliers: suppliers.map(serializeSupplier),
      purchaseOrders: purchaseOrders.map(serializePurchaseOrder),
      orders: orders.map(serializeOrder),
      customers: customers.map(serializeCustomer),
      employees: employees.map(serializeEmployee),
      settings: serializeSettings(settings, isAdmin),
    })
  })
)

// ORDERS
workspaceRouter.get(
  '/orders',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rows = await prisma.order.findMany({
      where: { businessId },
      orderBy: [{ createdAt: 'desc' }, { orderCode: 'desc' }],
    })
    res.json(rows.map(serializeOrder))
  })
)

workspaceRouter.post(
  '/orders',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const body = (req.body ?? {}) as Record<string, unknown>
    const customer =
      typeof body.customer === 'string' ? body.customer.trim() : ''
    const product =
      typeof body.product === 'string' ? body.product.trim() : ''
    const orderDate =
      typeof body.date === 'string' && body.date.trim()
        ? body.date.trim()
        : new Date().toISOString().slice(0, 10)

    if (!customer || !product) {
      throw new HttpError(400, 'Customer and product are required.')
    }
    const quantity = parseValidatedNumber(body.quantity, {
      fieldName: 'Quantity',
      min: 1,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 0,
      integerOnly: true,
    })
    const amount = parseValidatedNumber(body.amount, {
      fieldName: 'Order amount',
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 2,
    })

    const created = await prisma.$transaction(async (tx) => {
      const biz = await tx.business.update({
        where: { id: businessId },
        data: { nextOrderSeq: { increment: 1 } },
        select: { nextOrderSeq: true },
      })
      const orderCode = formatOrderCode(biz.nextOrderSeq - 1)

      return tx.order.create({
        data: {
          businessId,
          orderCode,
          customer,
          product,
          quantity,
          amount,
          status: mapOrderStatus(body.status),
          orderDate,
        },
      })
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'ORDER',
      action: 'ORDER_CREATED',
      message: `Created order ${created.orderCode} for ${created.customer}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 201,
      metadata: { orderCode: created.orderCode, amount: Number(created.amount) },
    })
    res.status(201).json(serializeOrder(created))
  })
)

workspaceRouter.put(
  '/orders/:id',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rawId = decodeURIComponent(String(req.params.id))
    const existing = await prisma.order.findFirst({
      where: {
        businessId,
        OR: [{ id: rawId }, { orderCode: rawId }],
      },
    })
    if (!existing) throw new HttpError(404, 'Order not found.')

    const body = (req.body ?? {}) as Record<string, unknown>
    const customer =
      typeof body.customer === 'string' ? body.customer.trim() : existing.customer
    const product =
      typeof body.product === 'string' ? body.product.trim() : existing.product
    const orderDate =
      typeof body.date === 'string' && body.date.trim()
        ? body.date.trim()
        : existing.orderDate

    if (!customer || !product) {
      throw new HttpError(400, 'Customer and product are required.')
    }
    const quantity =
      body.quantity !== undefined
        ? parseValidatedNumber(body.quantity, {
            fieldName: 'Quantity',
            min: 1,
            max: MAX_NUMERIC_VALUE,
            maxDecimals: 0,
            integerOnly: true,
          })
        : existing.quantity
    const amount =
      body.amount !== undefined
        ? parseValidatedNumber(body.amount, {
            fieldName: 'Order amount',
            min: 0,
            max: MAX_NUMERIC_VALUE,
            maxDecimals: 2,
          })
        : roundMoney(Number(existing.amount))
    const status =
      body.status !== undefined ? mapOrderStatus(body.status) : existing.status

    const updated = await prisma.order.update({
      where: { id: existing.id },
      data: { customer, product, quantity, amount, status, orderDate },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'ORDER',
      action: 'ORDER_UPDATED',
      message: `Updated order ${updated.orderCode}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
      metadata: { orderCode: updated.orderCode, status: updated.status },
    })
    res.json(serializeOrder(updated))
  })
)

workspaceRouter.patch(
  '/orders/:id/status',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rawId = decodeURIComponent(String(req.params.id))
    const existing = await prisma.order.findFirst({
      where: {
        businessId,
        OR: [{ id: rawId }, { orderCode: rawId }],
      },
    })
    if (!existing) throw new HttpError(404, 'Order not found.')

    const status = mapOrderStatus(
      (req.body as Record<string, unknown> | undefined)?.status
    )
    const updated = await prisma.order.update({
      where: { id: existing.id },
      data: { status },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'ORDER',
      action: 'ORDER_STATUS_UPDATED',
      message: `Updated order ${updated.orderCode} status to ${updated.status}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
    })
    res.json(serializeOrder(updated))
  })
)

workspaceRouter.delete(
  '/orders/:id',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rawId = decodeURIComponent(String(req.params.id))
    const existing = await prisma.order.findFirst({
      where: {
        businessId,
        OR: [{ id: rawId }, { orderCode: rawId }],
      },
    })
    if (!existing) throw new HttpError(404, 'Order not found.')
    await prisma.order.delete({ where: { id: existing.id } })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'ORDER',
      action: 'ORDER_DELETED',
      message: `Deleted order ${existing.orderCode}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 204,
    })
    res.status(204).send()
  })
)

// CUSTOMERS
workspaceRouter.get(
  '/customers',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rows = await prisma.customer.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializeCustomer))
  })
)

workspaceRouter.post(
  '/customers',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const phone =
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : '+91 98000 00000'

    if (!name || !email) {
      throw new HttpError(400, 'Customer name and email are required.')
    }
    const ordersCount = parseValidatedNumber(body.ordersCount ?? 0, {
      fieldName: 'Orders count',
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 0,
      integerOnly: true,
    })
    const totalSpent = parseValidatedNumber(body.totalSpent ?? 0, {
      fieldName: 'Total spent',
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 2,
    })

    const duplicate = await prisma.customer.findFirst({
      where: { businessId, email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    })
    if (duplicate) {
      throw new HttpError(409, `Customer with email "${email}" already exists.`)
    }

    try {
      const created = await prisma.customer.create({
        data: {
          businessId,
          name,
          email,
          phone,
          segment: mapSegment(body.segment),
          ordersCount: Math.trunc(ordersCount),
          totalSpent: roundMoney(totalSpent),
        },
      })
      void logAppEvent({
        businessId,
        userId: (req as AuthenticatedRequest).user?.id,
        category: 'CUSTOMER',
        action: 'CUSTOMER_CREATED',
        message: `Customer ${created.name} added`,
        metadata: { customerId: created.id },
      })
      res.status(201).json(serializeCustomer(created))
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new HttpError(409, `Customer with email "${email}" already exists.`)
      }
      throw err
    }
  })
)

workspaceRouter.put(
  '/customers/:id',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.customer.findFirst({
      where: { id, businessId },
      select: { id: true },
    })
    if (!existing) throw new HttpError(404, 'Customer not found.')

    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const phone =
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : '+91 98000 00000'

    if (!name || !email) {
      throw new HttpError(400, 'Customer name and email are required.')
    }
    const ordersCount = parseValidatedNumber(body.ordersCount ?? 0, {
      fieldName: 'Orders count',
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 0,
      integerOnly: true,
    })
    const totalSpent = parseValidatedNumber(body.totalSpent ?? 0, {
      fieldName: 'Total spent',
      min: 0,
      max: MAX_NUMERIC_VALUE,
      maxDecimals: 2,
    })

    const duplicate = await prisma.customer.findFirst({
      where: {
        businessId,
        email: { equals: email, mode: 'insensitive' },
        NOT: { id },
      },
      select: { id: true },
    })
    if (duplicate) {
      throw new HttpError(409, `Customer with email "${email}" already exists.`)
    }

    try {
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
      void logAppEvent({
        businessId,
        userId: (req as AuthenticatedRequest).user?.id,
        category: 'CUSTOMER',
        action: 'CUSTOMER_UPDATED',
        message: `Customer ${updated.name} updated`,
        metadata: { customerId: updated.id },
      })
      res.json(serializeCustomer(updated))
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new HttpError(409, `Customer with email "${email}" already exists.`)
      }
      throw err
    }
  })
)

workspaceRouter.delete(
  '/customers/:id',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.customer.findFirst({
      where: { id, businessId },
      select: { id: true },
    })
    if (!existing) throw new HttpError(404, 'Customer not found.')

    await prisma.customer.delete({ where: { id } })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'CUSTOMER',
      action: 'CUSTOMER_DELETED',
      message: `Customer ${id} deleted`,
      metadata: { customerId: id },
    })
    res.status(204).send()
  })
)

// EMPLOYEES (ADMIN-only + businessId-scoped)
workspaceRouter.get(
  '/employees',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rows = await prisma.employee.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializeEmployee))
  })
)

workspaceRouter.post(
  '/employees',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const role = typeof body.role === 'string' ? body.role.trim() : ''
    const department =
      typeof body.department === 'string' && body.department.trim()
        ? body.department.trim()
        : 'Operations'
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''

    if (!name || !role || !email) {
      throw new HttpError(400, 'Name, role, and email are required.')
    }

    const duplicate = await prisma.employee.findFirst({
      where: { businessId, email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    })
    if (duplicate) {
      throw new HttpError(409, `Employee with email "${email}" already exists.`)
    }

    const created = await prisma.employee.create({
      data: {
        businessId,
        name,
        role,
        department,
        email,
        status: mapEmployeeStatus(body.status),
      },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'EMPLOYEE',
      action: 'EMPLOYEE_CREATED',
      message: `Added employee ${created.name} (${created.role})`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 201,
    })
    res.status(201).json(serializeEmployee(created))
  })
)

workspaceRouter.put(
  '/employees/:id',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.employee.findFirst({
      where: { id, businessId },
      select: { id: true },
    })
    if (!existing) throw new HttpError(404, 'Employee not found.')

    const body = (req.body ?? {}) as Record<string, unknown>
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const role = typeof body.role === 'string' ? body.role.trim() : ''
    const department =
      typeof body.department === 'string' && body.department.trim()
        ? body.department.trim()
        : 'Operations'
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''

    if (!name || !role || !email) {
      throw new HttpError(400, 'Name, role, and email are required.')
    }

    const duplicate = await prisma.employee.findFirst({
      where: {
        businessId,
        email: { equals: email, mode: 'insensitive' },
        NOT: { id },
      },
      select: { id: true },
    })
    if (duplicate) {
      throw new HttpError(409, `Employee with email "${email}" already exists.`)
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
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'EMPLOYEE',
      action: 'EMPLOYEE_UPDATED',
      message: `Updated employee ${updated.name}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
    })
    res.json(serializeEmployee(updated))
  })
)

workspaceRouter.delete(
  '/employees/:id',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.employee.findFirst({
      where: { id, businessId },
      select: { id: true },
    })
    if (!existing) throw new HttpError(404, 'Employee not found.')

    await prisma.employee.delete({ where: { id } })
    res.status(204).send()
  })
)

// SETTINGS (ADMIN-only + businessId-scoped)
workspaceRouter.get(
  '/settings',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const businessId = requireBusinessId(req)
    const settings =
      (await prisma.businessSettings.findUnique({ where: { businessId } })) ??
      (await prisma.businessSettings.create({
        data: {
          businessId,
          businessName: req.user?.businessName ?? 'BizFlow Retail Pvt. Ltd.',
        },
      }))
    res.json(serializeSettings(settings))
  })
)

workspaceRouter.put(
  '/settings',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const body = (req.body ?? {}) as Record<string, unknown>
    const trimmedBusinessName =
      typeof body.businessName === 'string' && body.businessName.trim()
        ? body.businessName.trim()
        : undefined

    const updated = await prisma.$transaction(async (tx) => {
      if (trimmedBusinessName) {
        await tx.business.update({
          where: { id: businessId },
          data: { name: trimmedBusinessName },
        })
      }
      return tx.businessSettings.upsert({
        where: { businessId },
        update: {
          ...(trimmedBusinessName ? { businessName: trimmedBusinessName } : {}),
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
                lowStockThreshold: parseValidatedNumber(body.lowStockThreshold, {
                  fieldName: 'Low stock alert limit',
                  min: 1,
                  max: MAX_NUMERIC_VALUE,
                  maxDecimals: 0,
                  integerOnly: true,
                }),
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
        create: {
          businessId,
          ...(trimmedBusinessName ? { businessName: trimmedBusinessName } : {}),
        },
      })
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'SETTINGS',
      action: 'SETTINGS_UPDATED',
      message: `Updated business settings for ${updated.businessName}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
    })
    res.json(serializeSettings(updated))
  })
)

workspaceRouter.post(
  '/settings/reset',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (
      env.nodeEnv === 'production' ||
      process.env.ALLOW_DEMO_RESET !== 'true'
    ) {
      throw new HttpError(
        403,
        'Demo data reset is disabled in production and restricted environments.'
      )
    }

    const businessId = requireBusinessId(req)

    await prisma.$transaction(async (tx) => {
      await tx.saleItem.deleteMany({ where: { businessId } })
      await tx.sale.deleteMany({ where: { businessId } })
      await tx.purchaseReceipt.deleteMany({ where: { businessId } })
      await tx.purchaseOrderItem.deleteMany({ where: { businessId } })
      await tx.purchaseOrder.deleteMany({ where: { businessId } })
      await tx.order.deleteMany({ where: { businessId } })
      await tx.customer.deleteMany({ where: { businessId } })
      await tx.employee.deleteMany({ where: { businessId } })
      await tx.supplier.deleteMany({ where: { businessId } })
      await tx.product.deleteMany({ where: { businessId } })
      await tx.businessSettings.deleteMany({ where: { businessId } })

      await seedDatabase(tx, businessId, req.user?.businessName)
    })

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
      prisma.product.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.sale.findMany({
        where: { businessId },
        include: { items: true },
        orderBy: { soldAt: 'desc' },
      }),
      prisma.supplier.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.purchaseOrder.findMany({
        where: { businessId },
        include: { items: true, receipts: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.order.findMany({
        where: { businessId },
        orderBy: [{ createdAt: 'desc' }, { orderCode: 'desc' }],
      }),
      prisma.customer.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.employee.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.businessSettings.findUniqueOrThrow({ where: { businessId } }),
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
