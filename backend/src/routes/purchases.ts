import { Router } from 'express'
import {
  ProductUnit,
  PurchaseOrderStatus,
  PurchasePaymentStatus,
  UserRole,
} from '@prisma/client'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { logAppEvent } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import {
  roundMoney,
  roundQty,
  serializePurchaseOrder,
} from '../lib/serializers.js'
import { MAX_NUMERIC_VALUE, parseValidatedNumber } from '../lib/validation.js'
import { type AuthenticatedRequest, requireBusinessId, requireRole } from '../middleware/auth.js'

export const purchasesRouter = Router()

const VALID_UNITS = new Set<string>(['piece', 'kg', 'litre'])

function mapPaymentStatusInput(value: unknown): PurchasePaymentStatus {
  if (value === 'Partial') return PurchasePaymentStatus.Partial
  if (value === 'Paid (Recorded Locally)' || value === 'PaidRecordedLocally') {
    return PurchasePaymentStatus.PaidRecordedLocally
  }
  return PurchasePaymentStatus.Unpaid
}

async function findPOByIdOrCode(rawId: string, businessId: string) {
  const decoded = decodeURIComponent(rawId)
  return prisma.purchaseOrder.findFirst({
    where: {
      businessId,
      OR: [{ id: decoded }, { poCode: decoded }],
    },
    include: { items: true, receipts: true },
  })
}

purchasesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rows = await prisma.purchaseOrder.findMany({
      where: { businessId },
      include: { items: true, receipts: true },
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializePurchaseOrder))
  })
)

purchasesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const body = (req.body ?? {}) as {
      supplierId?: unknown
      status?: unknown
      paymentStatus?: unknown
      notes?: unknown
      items?: Array<{
        productId?: unknown
        unit?: unknown
        orderedQty?: unknown
        purchasePrice?: unknown
      }>
    }

    const supplierId =
      typeof body.supplierId === 'string' ? body.supplierId.trim() : ''
    if (!supplierId) {
      throw new HttpError(400, 'Please select a valid supplier.')
    }

    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, businessId },
    })
    if (!supplier) {
      throw new HttpError(404, 'Selected supplier was not found.')
    }

    const rawItems = Array.isArray(body.items) ? body.items : []
    if (rawItems.length === 0) {
      throw new HttpError(
        400,
        'Add at least one inventory product to the purchase order.'
      )
    }

    const initialStatus =
      body.status === 'Draft'
        ? PurchaseOrderStatus.Draft
        : PurchaseOrderStatus.Ordered
    const paymentStatus = mapPaymentStatusInput(body.paymentStatus)
    const notes =
      typeof body.notes === 'string' && body.notes.trim()
        ? body.notes.trim()
        : null

    const productIds = rawItems
      .map((i) => (typeof i.productId === 'string' ? i.productId.trim() : ''))
      .filter(Boolean)
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, businessId },
    })
    const productMap = new Map(products.map((p) => [p.id, p]))

    const mergedItems = new Map<
      string,
      {
        productId: string
        productName: string
        sku: string
        unit: ProductUnit
        orderedQty: number
        receivedQty: number
        purchasePrice: number
        lineTotal: number
      }
    >()

    for (const line of rawItems) {
      const productId =
        typeof line.productId === 'string' ? line.productId.trim() : ''
      const product = productMap.get(productId)
      if (!product) {
        throw new HttpError(
          404,
          'One or more selected products no longer exist in inventory.'
        )
      }

      const unitStr = typeof line.unit === 'string' ? line.unit : product.unit
      if (!VALID_UNITS.has(unitStr)) {
        throw new HttpError(400, `Unsupported unit "${unitStr}".`)
      }
      const unit = unitStr as ProductUnit

      const orderedQty = parseValidatedNumber(line.orderedQty, {
        fieldName: `Ordered quantity for "${product.name}"`,
        min: unit === ProductUnit.piece ? 1 : 0.001,
        max: MAX_NUMERIC_VALUE,
        maxDecimals: unit === ProductUnit.piece ? 0 : 3,
        integerOnly: unit === ProductUnit.piece,
      })
      const purchasePrice = parseValidatedNumber(line.purchasePrice, {
        fieldName: `Purchase price for "${product.name}"`,
        min: 0,
        max: MAX_NUMERIC_VALUE,
        maxDecimals: 2,
      })

      const existing = mergedItems.get(product.id)
      const cleanPrice = roundMoney(purchasePrice)
      if (existing) {
        const combinedQty = roundQty(existing.orderedQty + orderedQty)
        if (combinedQty > MAX_NUMERIC_VALUE) {
          throw new HttpError(
            400,
            `Ordered quantity for "${product.name}" cannot exceed ${MAX_NUMERIC_VALUE.toLocaleString('en-IN')}.`
          )
        }
        const combinedLineTotal = roundMoney(combinedQty * cleanPrice)
        if (combinedLineTotal > MAX_NUMERIC_VALUE) {
          throw new HttpError(
            400,
            `Line cost for "${product.name}" cannot exceed ${MAX_NUMERIC_VALUE.toLocaleString('en-IN')}.`
          )
        }
        mergedItems.set(product.id, {
          ...existing,
          orderedQty: combinedQty,
          purchasePrice: cleanPrice,
          unit,
          lineTotal: combinedLineTotal,
        })
      } else {
        const cleanQty = roundQty(orderedQty)
        const lineTotal = roundMoney(cleanQty * cleanPrice)
        if (lineTotal > MAX_NUMERIC_VALUE) {
          throw new HttpError(
            400,
            `Line cost for "${product.name}" cannot exceed ${MAX_NUMERIC_VALUE.toLocaleString('en-IN')}.`
          )
        }
        mergedItems.set(product.id, {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          unit,
          orderedQty: cleanQty,
          receivedQty: 0,
          purchasePrice: cleanPrice,
          lineTotal,
        })
      }
    }

    const poItems = Array.from(mergedItems.values())
    const totalCost = roundMoney(
      poItems.reduce((sum, item) => sum + item.lineTotal, 0)
    )
    if (totalCost > MAX_NUMERIC_VALUE) {
      throw new HttpError(
        400,
        `Total purchase order cost cannot exceed ${MAX_NUMERIC_VALUE.toLocaleString('en-IN')}.`
      )
    }

    // Creating a Draft or Ordered PO does NOT increase inventory stock.
    const created = await prisma.$transaction(async (tx) => {
      const biz = await tx.business.update({
        where: { id: businessId },
        data: { nextPoSeq: { increment: 1 } },
        select: { nextPoSeq: true },
      })
      const poCode = `#PO-${biz.nextPoSeq - 1}`

      return tx.purchaseOrder.create({
        data: {
          businessId,
          poCode,
          supplierId: supplier.id,
          supplierName: supplier.name,
          supplierPhone: supplier.phone,
          supplierEmail: supplier.email,
          supplierAddress: supplier.address,
          totalCost,
          status: initialStatus,
          paymentStatus,
          notes,
          items: {
            create: poItems.map((item) => ({
              ...item,
              businessId,
            })),
          },
        },
        include: { items: true, receipts: true },
      })
    })

    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'PURCHASE',
      action: 'PO_CREATED',
      message: `Created purchase order ${created.poCode} (${created.status})`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 201,
      metadata: { poCode: created.poCode, totalCost: Number(created.totalCost) },
    })

    res.status(201).json(serializePurchaseOrder(created))
  })
)

purchasesRouter.patch(
  '/:id/order',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const existing = await findPOByIdOrCode(String(req.params.id), businessId)
    if (!existing) {
      throw new HttpError(404, 'Purchase order not found.')
    }
    if (existing.status !== PurchaseOrderStatus.Draft) {
      throw new HttpError(
        400,
        `Only Draft purchase orders can be marked as Ordered.`
      )
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id: existing.id },
      data: { status: PurchaseOrderStatus.Ordered },
      include: { items: true, receipts: true },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'PURCHASE',
      action: 'PO_MARKED_ORDERED',
      message: `Marked ${updated.poCode} as Ordered`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
    })
    res.json(serializePurchaseOrder(updated))
  })
)

purchasesRouter.patch(
  '/:id/payment-status',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const existing = await findPOByIdOrCode(String(req.params.id), businessId)
    if (!existing) {
      throw new HttpError(404, 'Purchase order not found.')
    }
    const paymentStatus = mapPaymentStatusInput(
      (req.body as Record<string, unknown> | undefined)?.paymentStatus
    )
    const updated = await prisma.purchaseOrder.update({
      where: { id: existing.id },
      data: { paymentStatus },
      include: { items: true, receipts: true },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'PURCHASE',
      action: 'PO_PAYMENT_UPDATED',
      message: `Updated payment status for ${updated.poCode}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
    })
    res.json(serializePurchaseOrder(updated))
  })
)

purchasesRouter.delete(
  '/:id',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const existing = await findPOByIdOrCode(String(req.params.id), businessId)
    if (!existing) {
      throw new HttpError(404, 'Purchase order not found.')
    }
    if (existing.status !== PurchaseOrderStatus.Draft) {
      throw new HttpError(
        400,
        'Only Draft purchase orders can be deleted.'
      )
    }
    await prisma.purchaseOrder.delete({ where: { id: existing.id } })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'PURCHASE',
      action: 'PO_DELETED',
      message: `Deleted Draft purchase order ${existing.poCode}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 204,
    })
    res.status(204).send()
  })
)

purchasesRouter.post(
  '/:id/receive',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rawId = decodeURIComponent(String(req.params.id))
    const body = (req.body ?? {}) as {
      receiptToken?: unknown
      quantities?: Array<{ productId?: unknown; receiveQty?: unknown }>
    }

    const receiptToken =
      typeof body.receiptToken === 'string' && body.receiptToken.trim()
        ? body.receiptToken.trim()
        : ''
    if (!receiptToken) {
      throw new HttpError(400, 'A unique receiptToken is required.')
    }

    const rawQuantities = Array.isArray(body.quantities) ? body.quantities : []
    const receiveByProduct = new Map<string, number>()
    for (const entry of rawQuantities) {
      const productId =
        typeof entry.productId === 'string' ? entry.productId.trim() : ''
      if (!productId) {
        throw new HttpError(400, 'Please enter valid product information.')
      }
      const qty = parseValidatedNumber(entry.receiveQty, {
        fieldName: 'Received quantity',
        min: 0,
        max: MAX_NUMERIC_VALUE,
        maxDecimals: 3,
      })
      const nextSum = roundQty((receiveByProduct.get(productId) ?? 0) + qty)
      if (nextSum > MAX_NUMERIC_VALUE) {
        throw new HttpError(
          400,
          `Received quantity cannot exceed ${MAX_NUMERIC_VALUE.toLocaleString('en-IN')}.`
        )
      }
      receiveByProduct.set(productId, nextSum)
    }

    const po = await prisma.purchaseOrder.findFirst({
      where: {
        businessId,
        OR: [{ id: rawId }, { poCode: rawId }],
      },
      include: { items: true, receipts: true },
    })

    if (!po) {
      throw new HttpError(404, 'Purchase order not found.')
    }
    if (po.status === PurchaseOrderStatus.Draft) {
      throw new HttpError(
        400,
        `Purchase order ${po.poCode} is still a Draft. Mark it as Ordered before receiving goods.`
      )
    }
    if (po.status === PurchaseOrderStatus.Received) {
      throw new HttpError(
        409,
        `Purchase order ${po.poCode} is already marked as Received. Duplicate stock addition is blocked.`
      )
    }

    const duplicateReceipt = po.receipts.some(
      (r) => r.receiptToken === receiptToken
    )
    if (duplicateReceipt) {
      throw new HttpError(
        409,
        `Duplicate receipt submission detected for ${po.poCode}. Stock was not added again.`
      )
    }

    let totalReceivingNow = 0
    const updatedFlags: boolean[] = []
    const itemUpdates: Array<{
      itemId: string
      productId: string
      alreadyReceived: number
      receiveNow: number
      nextReceived: number
      purchasePrice: number
    }> = []

    for (const item of po.items) {
      const receiveNow = receiveByProduct.get(item.productId) ?? 0
      if (
        item.unit === ProductUnit.piece &&
        !Number.isInteger(receiveNow)
      ) {
        throw new HttpError(
          400,
          `Received quantity for "${item.productName}" (piece) must be a whole number.`
        )
      }

      const ordered = Number(item.orderedQty)
      const alreadyReceived = Number(item.receivedQty)
      const remaining = roundQty(ordered - alreadyReceived)

      if (receiveNow > remaining) {
        throw new HttpError(
          409,
          `Cannot receive ${receiveNow} ${item.unit} of "${item.productName}" — only ${remaining} remaining on ${po.poCode}.`
        )
      }

      const nextReceived = roundQty(alreadyReceived + receiveNow)
      updatedFlags.push(nextReceived >= ordered)

      if (receiveNow > 0) {
        totalReceivingNow = roundQty(totalReceivingNow + receiveNow)
        itemUpdates.push({
          itemId: item.id,
          productId: item.productId,
          alreadyReceived,
          receiveNow,
          nextReceived,
          purchasePrice: Number(item.purchasePrice),
        })
      }
    }

    if (totalReceivingNow <= 0) {
      throw new HttpError(
        400,
        'Enter a positive quantity to receive before confirming.'
      )
    }

    const allFullyReceived = updatedFlags.every(Boolean)
    const nextStatus = allFullyReceived
      ? PurchaseOrderStatus.Received
      : PurchaseOrderStatus.PartiallyReceived

    try {
      const txResults = await prisma.$transaction([
        prisma.purchaseReceipt.create({
          data: {
            businessId,
            purchaseOrderId: po.id,
            receiptToken,
          },
        }),
        ...itemUpdates.map((u) =>
          prisma.purchaseOrderItem.update({
            where: {
              id: u.itemId,
              businessId,
              receivedQty: u.alreadyReceived,
            },
            data: { receivedQty: u.nextReceived },
          })
        ),
        // Increment stock and update purchaseCost ONLY; never overwrite selling price
        ...itemUpdates.map((u) =>
          prisma.product.update({
            where: { id: u.productId, businessId },
            data: {
              stock: { increment: u.receiveNow },
              purchaseCost: u.purchasePrice,
            },
          })
        ),
        prisma.purchaseOrder.update({
          where: {
            id: po.id,
            businessId,
            status: {
              in: [
                PurchaseOrderStatus.Ordered,
                PurchaseOrderStatus.PartiallyReceived,
              ],
            },
          },
          data: { status: nextStatus },
          include: { items: true, receipts: true },
        }),
      ])

      const updatedPO = txResults[txResults.length - 1] as Awaited<
        ReturnType<typeof prisma.purchaseOrder.update<{
          where: { id: string }
          data: { status: PurchaseOrderStatus }
          include: { items: true; receipts: true }
        }>>
      >

      void logAppEvent({
        businessId,
        userId: (req as AuthenticatedRequest).user?.id,
        category: 'PURCHASE',
        action: 'PO_RECEIVED',
        message: `Received ${totalReceivingNow} units for ${updatedPO.poCode} (${updatedPO.status})`,
        method: req.method,
        path: req.originalUrl,
        statusCode: 200,
        metadata: { poCode: updatedPO.poCode, receivedUnits: totalReceivingNow },
      })

      res.status(200).json({
        purchaseOrder: serializePurchaseOrder(updatedPO),
        receivedUnits: totalReceivingNow,
      })
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err.code === 'P2002' || err.code === 'P2025')
      ) {
        throw new HttpError(
          409,
          `Duplicate or concurrent receipt detected for ${po.poCode}. Please refresh and try again.`
        )
      }
      throw err
    }
  })
)
