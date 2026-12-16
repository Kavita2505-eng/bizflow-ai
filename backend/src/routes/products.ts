import { Router } from 'express'
import { ProductUnit, UserRole } from '@prisma/client'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import { roundMoney, roundQty, serializeProduct } from '../lib/serializers.js'
import { requireBusinessId, requireRole } from '../middleware/auth.js'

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
  const price = Number(body.price)
  const stock = Number(body.stock)
  const unit = resolveUnit(
    name,
    sku,
    typeof body.unit === 'string' ? body.unit : undefined
  )
  const purchaseCost =
    body.purchaseCost !== undefined && body.purchaseCost !== null
      ? Number(body.purchaseCost)
      : undefined

  if (!name) throw new HttpError(400, 'Please enter a product name.')
  if (!sku) throw new HttpError(400, 'Please enter a valid SKU.')
  if (!Number.isFinite(price) || price < 0) {
    throw new HttpError(400, 'Price must be a valid non-negative number.')
  }
  if (
    !Number.isFinite(stock) ||
    stock < 0 ||
    (unit === ProductUnit.piece && !Number.isInteger(stock))
  ) {
    throw new HttpError(
      400,
      unit === ProductUnit.piece
        ? 'Stock for piece items must be a valid whole number (0 or greater).'
        : 'Stock must be a valid number (0 or greater).'
    )
  }
  if (
    purchaseCost !== undefined &&
    (!Number.isFinite(purchaseCost) || purchaseCost < 0)
  ) {
    throw new HttpError(400, 'Purchase cost must be a valid non-negative number.')
  }

  return {
    name,
    sku,
    category,
    unit,
    price: roundMoney(price),
    stock: roundQty(stock),
    purchaseCost: purchaseCost !== undefined ? roundMoney(purchaseCost) : undefined,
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
      select: { id: true },
    })
    if (!existing) {
      throw new HttpError(404, 'Product not found.')
    }
    await prisma.product.delete({ where: { id } })
    res.status(204).send()
  })
)
