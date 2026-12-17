import { Router } from 'express'
import { PaymentMethod, ProductUnit } from '@prisma/client'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import {
  roundMoney,
  roundQty,
  serializeCustomer,
  serializeSale,
} from '../lib/serializers.js'
import { requireBusinessId } from '../middleware/auth.js'

export const salesRouter = Router()

const VALID_METHODS = new Set<string>(['Cash', 'UPI', 'Card'])

salesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const sales = await prisma.sale.findMany({
      where: { businessId },
      include: { items: true },
      orderBy: { soldAt: 'desc' },
    })
    res.json(sales.map(serializeSale))
  })
)

salesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const body = (req.body ?? {}) as {
      items?: Array<{ productId?: unknown; quantity?: unknown }>
      paymentMethod?: unknown
      paymentReference?: unknown
      customerId?: unknown
      customerName?: unknown
      requestToken?: unknown
    }

    const rawItems = Array.isArray(body.items) ? body.items : []
    if (rawItems.length === 0) {
      throw new HttpError(
        400,
        'Cart is empty. Add at least one product before completing a sale.'
      )
    }

    const methodStr =
      typeof body.paymentMethod === 'string' ? body.paymentMethod : ''
    if (!VALID_METHODS.has(methodStr)) {
      throw new HttpError(400, 'Payment method must be Cash, UPI, or Card.')
    }
    const paymentMethod = methodStr as PaymentMethod

    const qtyByProduct = new Map<string, number>()
    for (const line of rawItems) {
      const productId =
        typeof line.productId === 'string' ? line.productId.trim() : ''
      const quantity = Number(line.quantity)
      if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
        throw new HttpError(
          400,
          'All cart items must include a valid productId and quantity greater than 0.'
        )
      }
      qtyByProduct.set(
        productId,
        roundQty((qtyByProduct.get(productId) ?? 0) + quantity)
      )
    }

    const paymentReference =
      typeof body.paymentReference === 'string' && body.paymentReference.trim()
        ? body.paymentReference.trim()
        : null
    const requestedCustomerId =
      typeof body.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim()
        : null
    const requestedCustomerName =
      typeof body.customerName === 'string' && body.customerName.trim()
        ? body.customerName.trim()
        : 'Walk-in Customer'
    const requestToken =
      typeof body.requestToken === 'string' && body.requestToken.trim()
        ? body.requestToken.trim()
        : null

    const productIds = Array.from(qtyByProduct.keys())
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, businessId },
    })
    const productMap = new Map(products.map((p) => [p.id, p]))

    const saleItemCreates: Array<{
      productId: string
      productName: string
      sku: string
      unit: ProductUnit
      unitPrice: number
      quantity: number
      lineTotal: number
    }> = []

    const deductionChecks: Array<{
      id: string
      name: string
      requestedQty: number
    }> = []

    for (const [productId, requestedQty] of qtyByProduct.entries()) {
      const product = productMap.get(productId)
      if (!product) {
        throw new HttpError(
          404,
          'One or more selected products no longer exist in inventory.'
        )
      }
      if (
        product.unit === ProductUnit.piece &&
        !Number.isInteger(requestedQty)
      ) {
        throw new HttpError(
          400,
          `Quantity for "${product.name}" (piece) must be a positive whole number.`
        )
      }

      const currentStock = Number(product.stock)
      if (currentStock < requestedQty) {
        throw new HttpError(
          409,
          `Insufficient stock for "${product.name}": requested ${requestedQty} ${product.unit}, available ${currentStock} ${product.unit}.`
        )
      }

      deductionChecks.push({
        id: product.id,
        name: product.name,
        requestedQty,
      })

      const unitPrice = Number(product.price)
      saleItemCreates.push({
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        unit: product.unit,
        unitPrice,
        quantity: requestedQty,
        lineTotal: roundMoney(unitPrice * requestedQty),
      })
    }

    const subtotal = roundMoney(
      saleItemCreates.reduce((sum, item) => sum + item.lineTotal, 0)
    )

    const paymentStatus =
      paymentMethod === PaymentMethod.Cash
        ? 'Recorded (Cash)'
        : 'Recorded (Unverified — No Gateway)'

    try {
      const { createdSale, updatedCustomer } = await prisma.$transaction(
        async (tx) => {
          if (requestToken) {
            const existingRequest = await tx.sale.findUnique({
              where: {
                businessId_requestToken: {
                  businessId,
                  requestToken,
                },
              },
              select: { id: true },
            })
            if (existingRequest) {
              throw new HttpError(
                409,
                'Duplicate checkout submission detected. Stock and customer totals were not updated twice.'
              )
            }
          }

          let resolvedCustomerId: string | null = null
          let resolvedCustomerName = requestedCustomerName

          if (requestedCustomerId) {
            const customer = await tx.customer.findFirst({
              where: { id: requestedCustomerId, businessId },
            })
            if (!customer) {
              throw new HttpError(404, 'Selected customer was not found.')
            }
            resolvedCustomerId = customer.id
            resolvedCustomerName = customer.name
          } else if (
            requestedCustomerName.toLowerCase() !== 'walk-in customer'
          ) {
            const matches = await tx.customer.findMany({
              where: {
                businessId,
                name: { equals: requestedCustomerName, mode: 'insensitive' },
              },
              take: 2,
            })
            if (matches.length === 1) {
              resolvedCustomerId = matches[0].id
              resolvedCustomerName = matches[0].name
            }
          }

          for (const item of deductionChecks) {
            await tx.product.update({
              where: {
                id: item.id,
                businessId,
                stock: { gte: item.requestedQty },
              },
              data: {
                stock: { decrement: item.requestedQty },
              },
            })
          }

          const biz = await tx.business.update({
            where: { id: businessId },
            data: { nextSaleSeq: { increment: 1 } },
            select: { nextSaleSeq: true },
          })
          const saleCode = `#SALE-${biz.nextSaleSeq - 1}`

          const sale = await tx.sale.create({
            data: {
              businessId,
              saleCode,
              customerId: resolvedCustomerId,
              customerName: resolvedCustomerName,
              subtotal,
              totalAmount: subtotal,
              paymentMethod,
              paymentStatus,
              paymentReference,
              requestToken,
              items: {
                create: saleItemCreates.map((item) => ({
                  ...item,
                  businessId,
                })),
              },
            },
            include: { items: true },
          })

          const customer = resolvedCustomerId
            ? await tx.customer.update({
                where: { id: resolvedCustomerId, businessId },
                data: {
                  ordersCount: { increment: 1 },
                  totalSpent: { increment: subtotal },
                },
              })
            : null

          return { createdSale: sale, updatedCustomer: customer }
        }
      )

      res.status(201).json({
        ...serializeSale(createdSale),
        ...(updatedCustomer
          ? { updatedCustomer: serializeCustomer(updatedCustomer) }
          : {}),
      })
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err) {
        if (err.code === 'P2025') {
          throw new HttpError(
            409,
            'Insufficient stock due to a concurrent sale. Please review your cart.'
          )
        }
        if (err.code === 'P2002') {
          throw new HttpError(
            409,
            'Duplicate checkout submission detected. Stock and customer totals were not updated twice.'
          )
        }
      }
      throw err
    }
  })
)
