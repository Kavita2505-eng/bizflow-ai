import { Router } from 'express'
import { ProductUnit, UserRole } from '@prisma/client'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { logAppEvent } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import { serializeProduct } from '../lib/serializers.js'
import { MAX_NUMERIC_VALUE, parseValidatedNumber } from '../lib/validation.js'
import { type AuthenticatedRequest, requireBusinessId, requireRole } from '../middleware/auth.js'

export const productsRouter = Router()

const VALID_UNITS = new Set<string>(['piece', 'kg', 'litre'])

function resolveUnit(name: string, sku: string, requestedUnit?: string): ProductUnit {
  const isRice =
    name.trim().toLowerCase() === 'rice' ||
    sku.trim().toUpperCase() === 'SKU:RICE001'
  if (isRice && (!requestedUnit || requestedUnit === 'piece')) {
    return ProductUnit.kg
  }
  if (requestedUnit && VALID_UNITS.has(requestedUnit)) {
    return requestedUnit as ProductUnit
  }
  return ProductUnit.piece
}

function validateProductPayload(body: Record<string, unknown>) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const sku = typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : ''
  const category =
    typeof body.category === 'string' && body.category.trim()
      ? body.category.trim()
      : 'Other'
  const unit = resolveUnit(
    name,
    sku,
    typeof body.unit === 'string' ? body.unit : undefined
  )

  if (!name) throw new HttpError(400, 'Please enter a product name.')
  if (!sku) throw new HttpError(400, 'Please enter a valid product code (SKU).')

  const price = parseValidatedNumber(body.price, {
    fieldName: 'Selling price',
    min: 0,
    max: MAX_NUMERIC_VALUE,
    maxDecimals: 2,
  })
  const stock = parseValidatedNumber(body.stock, {
    fieldName: `Stock quantity (${unit})`,
    min: 0,
    max: MAX_NUMERIC_VALUE,
    maxDecimals: unit === ProductUnit.piece ? 0 : 3,
    integerOnly: unit === ProductUnit.piece,
  })
  const purchaseCost =
    body.purchaseCost !== undefined &&
    body.purchaseCost !== null &&
    body.purchaseCost !== ''
      ? parseValidatedNumber(body.purchaseCost, {
          fieldName: 'Purchase cost',
          min: 0,
          max: MAX_NUMERIC_VALUE,
          maxDecimals: 2,
        })
      : undefined

  return {
    name,
    sku,
    category,
    unit,
    price,
    stock,
    purchaseCost,
  }
}

productsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rows = await prisma.product.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializeProduct))
  })
)

productsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const data = validateProductPayload(req.body ?? {})
    const duplicate = await prisma.product.findUnique({
      where: {
        businessId_sku: {
          businessId,
          sku: data.sku,
        },
      },
    })
    if (duplicate) {
      throw new HttpError(
        409,
        `SKU "${data.sku}" already exists. Please use a unique SKU.`
      )
    }

    const created = await prisma.product.create({
      data: {
        businessId,
        name: data.name,
        sku: data.sku,
        category: data.category,
        unit: data.unit,
        price: data.price,
        stock: data.stock,
        ...(data.purchaseCost !== undefined
          ? { purchaseCost: data.purchaseCost }
          : {}),
      },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'INVENTORY',
      action: 'PRODUCT_CREATED',
      message: `Added product ${created.name} (${created.sku})`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 201,
    })
    res.status(201).json(serializeProduct(created))
  })
)

productsRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.product.findFirst({
      where: { id, businessId },
    })
    if (!existing) {
      throw new HttpError(404, 'Product not found.')
    }

    const data = validateProductPayload(req.body ?? {})
    const duplicate = await prisma.product.findFirst({
      where: { businessId, sku: data.sku, NOT: { id } },
    })
    if (duplicate) {
      throw new HttpError(
        409,
        `SKU "${data.sku}" already exists. Please use a unique SKU.`
      )
    }

    const updated = await prisma.product.update({
      where: { id },
      data: {
        name: data.name,
        sku: data.sku,
        category: data.category,
        unit: data.unit,
        price: data.price,
        stock: data.stock,
        ...(data.purchaseCost !== undefined
          ? { purchaseCost: data.purchaseCost }
          : {}),
      },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'INVENTORY',
      action: 'PRODUCT_UPDATED',
      message: `Updated product ${updated.name} (${updated.sku})`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
    })
    res.json(serializeProduct(updated))
  })
)

productsRouter.delete(
  '/:id',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.product.findFirst({
      where: { id, businessId },
      select: { id: true, name: true, sku: true },
    })
    if (!existing) {
      throw new HttpError(404, 'Product not found.')
    }
    await prisma.product.delete({ where: { id } })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'INVENTORY',
      action: 'PRODUCT_DELETED',
      message: `Deleted product ${existing.name} (${existing.sku})`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 204,
    })
    res.status(204).send()
  })
)
