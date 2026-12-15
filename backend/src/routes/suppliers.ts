import { Router } from 'express'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import { serializeSupplier } from '../lib/serializers.js'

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
  asyncHandler(async (_req, res) => {
    const rows = await prisma.supplier.findMany({
      orderBy: { createdAt: 'desc' },
    })
    res.json(rows.map(serializeSupplier))
  })
)

suppliersRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = validateSupplierPayload(req.body ?? {})
    const created = await prisma.supplier.create({ data })
    res.status(201).json(serializeSupplier(created))
  })
)

suppliersRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    const data = validateSupplierPayload(req.body ?? {})
    const updated = await prisma.supplier.update({
      where: { id },
      data,
    })
    res.json(serializeSupplier(updated))
  })
)

suppliersRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    await prisma.supplier.delete({ where: { id } })
    res.status(204).send()
  })
)
