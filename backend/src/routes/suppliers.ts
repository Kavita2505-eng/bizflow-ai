import { Router } from 'express'
import { UserRole } from '@prisma/client'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { logAppEvent } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import { serializeSupplier } from '../lib/serializers.js'
import { type AuthenticatedRequest, requireBusinessId, requireRole } from '../middleware/auth.js'

export const suppliersRouter = Router()

function validateSupplierPayload(body: Record<string, unknown>) {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const address = typeof body.address === 'string' ? body.address.trim() : ''

  if (!name || !phone || !email || !address) {
    throw new HttpError(
      400,
      'Supplier name, phone, email, and address are all required.'
    )
  }

  return { name, phone, email, address }
}

suppliersRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rows = await prisma.supplier.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializeSupplier))
  })
)

suppliersRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const data = validateSupplierPayload(req.body ?? {})
    const created = await prisma.supplier.create({
      data: {
        ...data,
        businessId,
      },
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'SUPPLIER',
      action: 'SUPPLIER_CREATED',
      message: `Added supplier ${created.name}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 201,
    })
    res.status(201).json(serializeSupplier(created))
  })
)

suppliersRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.supplier.findFirst({
      where: { id, businessId },
      select: { id: true },
    })
    if (!existing) {
      throw new HttpError(404, 'Supplier not found.')
    }

    const data = validateSupplierPayload(req.body ?? {})
    const updated = await prisma.supplier.update({
      where: { id },
      data,
    })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'SUPPLIER',
      action: 'SUPPLIER_UPDATED',
      message: `Updated supplier ${updated.name}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 200,
    })
    res.json(serializeSupplier(updated))
  })
)

suppliersRouter.delete(
  '/:id',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const id = String(req.params.id)
    const existing = await prisma.supplier.findFirst({
      where: { id, businessId },
      select: { id: true, name: true },
    })
    if (!existing) {
      throw new HttpError(404, 'Supplier not found.')
    }
    await prisma.supplier.delete({ where: { id } })
    void logAppEvent({
      businessId,
      userId: (req as AuthenticatedRequest).user?.id,
      category: 'SUPPLIER',
      action: 'SUPPLIER_DELETED',
      message: `Deleted supplier ${existing.name}`,
      method: req.method,
      path: req.originalUrl,
      statusCode: 204,
    })
    res.status(204).send()
  })
)
