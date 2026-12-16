import { Router } from 'express'
import { Prisma, UserRole } from '@prisma/client'
import {
  hashPassword,
  serializeUser,
  signAuthToken,
  verifyPassword,
} from '../lib/auth.js'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'
import {
  type AuthenticatedRequest,
  requireAuth,
  requireBusinessId,
  requireRole,
} from '../middleware/auth.js'
import { createRateLimiter } from '../middleware/rateLimit.js'

export const authRouter = Router()

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
})

function parseCredentials(body: Record<string, unknown>, requireName: boolean) {
  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''

  if (requireName && !name) {
    throw new HttpError(400, 'Full name is required.')
  }
  if (!email || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address.')
  }
  if (password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters long.')
  }

  return { name, email, password }
}

authRouter.get(
  '/status',
  asyncHandler(async (_req, res) => {
    const userCount = await prisma.user.count()
    res.json({ setupRequired: userCount === 0, registrationEnabled: true })
  })
)

// Initial admin registration — permitted ONLY when no users exist yet; claims legacy business
authRouter.post(
  '/setup',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const { name, email, password } = parseCredentials(body, true)
    const requestedBusinessName =
      typeof body.businessName === 'string' && body.businessName.trim()
        ? body.businessName.trim()
        : null

    try {
      const { user, business } = await prisma.$transaction(
        async (tx) => {
          const existingCount = await tx.user.count()
          if (existingCount > 0) {
            throw new HttpError(
              403,
              'Initial admin setup has already been completed. Please sign in or register a new business.'
            )
          }

          let targetBusiness = await tx.business.findUnique({
            where: { id: 'biz_legacy_default' },
          })
          if (!targetBusiness) {
            targetBusiness = await tx.business.create({
              data: {
                id: 'biz_legacy_default',
                name: requestedBusinessName ?? 'BizFlow Retail Pvt. Ltd.',
              },
            })
          } else if (requestedBusinessName) {
            targetBusiness = await tx.business.update({
              where: { id: targetBusiness.id },
              data: { name: requestedBusinessName },
            })
          }

          await tx.businessSettings.upsert({
            where: { businessId: targetBusiness.id },
            update: {
              ...(requestedBusinessName ? { businessName: requestedBusinessName } : {}),
              adminName: name,
              adminEmail: email,
              adminRole: 'Administrator',
            },
            create: {
              businessId: targetBusiness.id,
              businessName: targetBusiness.name,
              adminName: name,
              adminEmail: email,
              adminRole: 'Administrator',
            },
          })

          const createdUser = await tx.user.create({
            data: {
              businessId: targetBusiness.id,
              name,
              email,
              role: UserRole.ADMIN,
              passwordHash: hashPassword(password),
            },
          })

          return { user: createdUser, business: targetBusiness }
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      )

      const token = signAuthToken(user)
      res.status(201).json({ token, user: serializeUser(user, business.name) })
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2034'
      ) {
        throw new HttpError(
          409,
          'Concurrent setup detected. Please sign in with the created admin account.'
        )
      }
      throw err
    }
  })
)

// Self-service multi-tenant business registration — creates a fresh isolated Business + ADMIN user
authRouter.post(
  '/register',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const businessName =
      typeof body.businessName === 'string' ? body.businessName.trim() : ''
    if (!businessName) {
      throw new HttpError(400, 'Business name is required.')
    }
    const { name, email, password } = parseCredentials(body, true)

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) {
      throw new HttpError(409, `An account with email "${email}" already exists.`)
    }

    const { user, business } = await prisma.$transaction(async (tx) => {
      const createdBusiness = await tx.business.create({
        data: { name: businessName },
      })

      await tx.businessSettings.create({
        data: {
          businessId: createdBusiness.id,
          businessName: createdBusiness.name,
          adminName: name,
          adminEmail: email,
          adminRole: 'Administrator',
        },
      })

      const createdUser = await tx.user.create({
        data: {
          businessId: createdBusiness.id,
          name,
          email,
          role: UserRole.ADMIN,
          passwordHash: hashPassword(password),
        },
      })

      return { user: createdUser, business: createdBusiness }
    })

    const token = signAuthToken(user)
    res.status(201).json({ token, user: serializeUser(user, business.name) })
  })
)

authRouter.post(
  '/login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!email || !password) {
      throw new HttpError(400, 'Email and password are required.')
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { business: { select: { name: true, isActive: true } } },
    })
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new HttpError(401, 'Invalid email or password.')
    }
    if (!user.business || !user.business.isActive) {
      throw new HttpError(403, 'Business workspace is inactive.')
    }

    const token = signAuthToken(user)
    res.json({ token, user: serializeUser(user, user.business.name) })
  })
)

authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (req.user) {
      await prisma.user.update({
        where: { id: req.user.id },
        data: { tokenVersion: { increment: 1 } },
      })
    }
    res.json({ ok: true })
  })
)

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user })
  })
)

authRouter.get(
  '/users',
  requireAuth,
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const businessId = requireBusinessId(req)
    const users = await prisma.user.findMany({
      where: { businessId },
      include: { business: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    })
    res.json(users.map((u) => serializeUser(u)))
  })
)

authRouter.post(
  '/users',
  requireAuth,
  requireRole(UserRole.ADMIN),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const businessId = requireBusinessId(req)
    const body = (req.body ?? {}) as Record<string, unknown>
    const { name, email, password } = parseCredentials(body, true)
    const role = body.role === UserRole.ADMIN ? UserRole.ADMIN : UserRole.STAFF

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) {
      throw new HttpError(409, `An account with email "${email}" already exists.`)
    }

    const created = await prisma.user.create({
      data: {
        businessId,
        name,
        email,
        role,
        passwordHash: hashPassword(password),
      },
      include: { business: { select: { name: true } } },
    })

    res.status(201).json(serializeUser(created))
  })
)
