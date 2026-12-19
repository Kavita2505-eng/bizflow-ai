import type { NextFunction, Request, Response } from 'express'
import { Prisma } from '@prisma/client'
import { logAppEvent, redactSensitiveText } from './logger.js'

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

function isDatabaseConnectivityError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientInitializationError) return true
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return ['P1000', 'P1001', 'P1002', 'P1008', 'P1017', 'P2024'].includes(err.code)
  }
  if (err instanceof Error) {
    return /(ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|Can't reach database|Connection terminated)/i.test(
      err.message
    )
  }
  return false
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const authUser = (req as Request & { user?: { id?: string; businessId?: string } }).user
  const path = req.originalUrl || req.url

  if (err instanceof HttpError) {
    if (err.status >= 500) {
      void logAppEvent({
        businessId: authUser?.businessId ?? null,
        userId: authUser?.id ?? null,
        category: 'API',
        level: 'ERROR',
        action: 'HTTP_ERROR',
        message: err.message,
        method: req.method,
        path,
        statusCode: err.status,
      })
    }
    res.status(err.status).json({ error: err.message })
    return
  }

  if (isDatabaseConnectivityError(err)) {
    console.error('Database connectivity error:', redactSensitiveText(err instanceof Error ? err.message : String(err)))
    void logAppEvent({
      businessId: authUser?.businessId ?? null,
      userId: authUser?.id ?? null,
      category: 'DATABASE',
      level: 'ERROR',
      action: 'DB_CONNECTIVITY_ERROR',
      message: err instanceof Error ? err.message : 'Database connectivity failure',
      method: req.method,
      path,
      statusCode: 503,
    })
    res.status(503).json({
      error: 'Unable to connect right now. Please try again.',
    })
    return
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    console.error('Database validation error:', redactSensitiveText(err.message))
    void logAppEvent({
      businessId: authUser?.businessId ?? null,
      userId: authUser?.id ?? null,
      category: 'DATABASE',
      level: 'WARN',
      action: 'DB_VALIDATION_ERROR',
      message: err.message,
      method: req.method,
      path,
      statusCode: 400,
    })
    res.status(400).json({ error: 'Please enter valid information.' })
    return
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    console.error(`Prisma error (${err.code}):`, redactSensitiveText(err.message))
    void logAppEvent({
      businessId: authUser?.businessId ?? null,
      userId: authUser?.id ?? null,
      category: 'DATABASE',
      level: err.code === 'P2002' || err.code === 'P2025' ? 'WARN' : 'ERROR',
      action: `PRISMA_${err.code}`,
      message: err.message,
      method: req.method,
      path,
      statusCode: err.code === 'P2025' ? 404 : err.code === 'P2002' || err.code === 'P2003' ? 409 : 400,
    })

    if (err.code === 'P2002') {
      res.status(409).json({
        error: 'This record already exists. Please use a unique value.',
      })
      return
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        error:
          'This record is linked to existing orders or sales and cannot be removed.',
      })
      return
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: 'The requested item could not be found.' })
      return
    }
    if (err.code === 'P2000' || err.code === 'P2006') {
      res.status(400).json({ error: 'Please enter valid information.' })
      return
    }
  }

  const rawMessage = err instanceof Error ? err.message : String(err)
  console.error('Unhandled backend error:', redactSensitiveText(rawMessage, 600))
  void logAppEvent({
    businessId: authUser?.businessId ?? null,
    userId: authUser?.id ?? null,
    category: 'SYSTEM',
    level: 'ERROR',
    action: 'UNHANDLED_SERVER_ERROR',
    message: rawMessage,
    method: req.method,
    path,
    statusCode: 500,
  })

  res.status(500).json({
    error: 'Something went wrong. Please try again.',
  })
}
