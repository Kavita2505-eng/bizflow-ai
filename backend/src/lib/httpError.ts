import type { NextFunction, Request, Response } from 'express'
import { Prisma } from '@prisma/client'

export class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message })
    return
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        error: 'A record with this unique identifier already exists.',
      })
      return
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        error:
          'This record is referenced by existing sales, purchase orders, or related records and cannot be removed.',
      })
      return
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: 'Requested record was not found.' })
      return
    }
  }

  console.error('Unhandled backend error:', err)
  const message =
    process.env.NODE_ENV !== 'production' && err instanceof Error
      ? err.message
      : 'Internal server error'
  res.status(500).json({ error: message })
}
