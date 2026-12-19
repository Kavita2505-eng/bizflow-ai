import { Router } from 'express'
import { LogCategory, LogLevel, UserRole } from '@prisma/client'
import { asyncHandler } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import { requireBusinessId, requireRole } from '../middleware/auth.js'

export const logsRouter = Router()

const VALID_CATEGORIES = new Set<string>(Object.values(LogCategory))
const VALID_LEVELS = new Set<string>(Object.values(LogLevel))

logsRouter.get(
  '/',
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req, res) => {
    const businessId = requireBusinessId(req)
    const rawLimit = Number(req.query.limit ?? 50)
    const limit = Number.isFinite(rawLimit)
      ? Math.min(200, Math.max(1, Math.trunc(rawLimit)))
      : 50
    const category =
      typeof req.query.category === 'string' && VALID_CATEGORIES.has(req.query.category)
        ? (req.query.category as LogCategory)
        : undefined
    const level =
      typeof req.query.level === 'string' && VALID_LEVELS.has(req.query.level)
        ? (req.query.level as LogLevel)
        : undefined
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''

    const rows = await prisma.appLog.findMany({
      where: {
        businessId,
        ...(category ? { category } : {}),
        ...(level ? { level } : {}),
        ...(q
          ? {
              OR: [
                { action: { contains: q, mode: 'insensitive' } },
                { message: { contains: q, mode: 'insensitive' } },
                { path: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    res.json(
      rows.map((row) => ({
        id: row.id,
        category: row.category,
        level: row.level,
        action: row.action,
        message: row.message,
        method: row.method,
        path: row.path,
        statusCode: row.statusCode,
        createdAt: row.createdAt.toISOString(),
      }))
    )
  })
)
