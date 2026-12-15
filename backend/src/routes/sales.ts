import { Router } from 'express'
import { PaymentMethod, ProductUnit } from '@prisma/client'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import { roundMoney, roundQty, serializeSale } from '../lib/serializers.js'

export const salesRouter = Router()

const VALID_METHODS = new Set<string>(['Cash', 'UPI', 'Card'])

salesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const sales = await prisma.sale.findMany({
      include: { items: true },
      orderBy: { soldAt: 'desc' },
    })
    res.json(sales.map(serializeSale))
  })
)

salesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as {
      items?: Array<{ productId?: unknown; quantity?: unknown }>
      paymentMethod?: unknown
      paymentReference?: unknown
      customerName?: unknown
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
    const customerName =
      typeof body.customerName === 'string' && body.customerName.trim()
        ? body.customerName.trim()
        : 'Walk-in Customer'

    const productIds = Array.from(qtyByProduct.keys())
    const [products, existingSales] = await Promise.all([
      prisma.product.findMany({
        where: { id: { in: productIds } },
      }),
      prisma.sale.findMany({
        select: { saleCode: true },
      }),
    ])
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

    const existingNums = existingSales
      .map((s) => Number(s.saleCode.replace('#SALE-', '')))
      .filter((n) => Number.isFinite(n))
    const nextNum =
      existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1001
    const saleCode = `#SALE-${nextNum}`

    const paymentStatus =
      paymentMethod === PaymentMethod.Cash
        ? 'Recorded (Cash)'
        : 'Recorded (Unverified — No Gateway)'

    try {
      const txResults = await prisma.$transaction([
        ...deductionChecks.map((item) =>
          prisma.product.update({
            where: {
              id: item.id,
              stock: { gte: item.requestedQty },
            },
            data: {
              stock: { decrement: item.requestedQty },
            },
          })
        ),
        prisma.sale.create({
          data: {
            saleCode,
            customerName,
            subtotal,
            totalAmount: subtotal,
            paymentMethod,
            paymentStatus,
            paymentReference,
            items: {
              create: saleItemCreates,
            },
          },
          include: { items: true },
        }),
      ])

      const createdSale = txResults[txResults.length - 1] as Awaited<
        ReturnType<typeof prisma.sale.create<{
          data: never
          include: { items: true }
        }>>
      >

      res.status(201).json(serializeSale(createdSale))
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        err.code === 'P2025'
      ) {
        throw new HttpError(
          409,
          'Insufficient stock due to a concurrent sale. Please review your cart.'
        )
      }
      throw err
    }
  })
)
