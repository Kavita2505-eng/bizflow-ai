import { Router } from 'express'
import { Prisma, UserRole } from '@prisma/client'
import {
  hashPassword,
  serializeUser,
  signAuthToken,
  verifyPassword,
} from '../lib/auth.js'
import { asyncHandler, HttpError } from '../lib/httpError.js'
import { logAppEvent } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'
import {
  type AuthenticatedRequest,
  requireAuth,
  requireBusinessId,
  requireRole,
} from '../middleware/auth.js'
import { createRateLimiter } from '../middleware/rateLimit.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface AuthRateLimitConfig {
  windowMs?: number
  loginIpMax?: number
  loginAccountMax?: number
  registerMax?: number
  setupMax?: number
  teamAdminMax?: number
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : ''
}

function parsePassword(raw: unknown): string {
  const password = typeof raw === 'string' ? raw : ''
  if (password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters long.')
  }
  return password
}

function parseCredentials(body: Record<string, unknown>, requireName: boolean) {
  const email = normalizeEmail(body.email)
  const password = parsePassword(body.password)
  const name = typeof body.name === 'string' ? body.name.trim() : ''

  if (requireName && !name) {
    throw new HttpError(400, 'Full name is required.')
  }
  if (!email || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address.')
  }

  return { name, email, password }
}

function parseRole(rawRole: unknown, defaultRole?: UserRole): UserRole {
  if (rawRole === undefined && defaultRole !== undefined) {
    return defaultRole
  }
  if (rawRole === UserRole.ADMIN || rawRole === UserRole.STAFF) {
    return rawRole
  }
  throw new HttpError(400, 'Role must be ADMIN or STAFF.')
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
  )
}

function buildDuplicateEmailError(
  email: string,
  existingBusinessId: string,
  currentBusinessId?: string
): HttpError {
  if (currentBusinessId && existingBusinessId === currentBusinessId) {
    return new HttpError(
      409,
      `A team member with email "${email}" already exists in your business.`
    )
  }
  return new HttpError(
    409,
    `Email "${email}" is already registered to another BizFlow workspace. Each user account requires a unique email address.`
  )
}

async function findBusinessTeamMember(id: string, businessId: string) {
  const member = await prisma.user.findFirst({
    where: { id, businessId },
    include: { business: { select: { name: true } } },
  })
  if (!member) {
    throw new HttpError(404, 'Team member not found.')
  }
  return member
}

export function createAuthRouter(config: AuthRateLimitConfig = {}) {
  const router = Router()
  const windowMs = config.windowMs ?? 15 * 60 * 1000

  const setupRateLimiter = createRateLimiter({
    windowMs,
    maxRequests: config.setupMax ?? 10,
    message: 'Too many setup attempts. Please wait a few minutes and try again.',
  })

  const registerRateLimiter = createRateLimiter({
    windowMs,
    maxRequests: config.registerMax ?? 8,
    message: 'Too many registration attempts. Please wait a few minutes and try again.',
  })

  const loginIpRateLimiter = createRateLimiter({
    windowMs,
    maxRequests: config.loginIpMax ?? 25,
    message: 'Too many login attempts from this network. Please wait and try again.',
  })

  const loginAccountRateLimiter = createRateLimiter({
    windowMs,
    maxRequests: config.loginAccountMax ?? 10,
    message: 'Too many login attempts for this account. Please wait a few minutes and try again.',
    keyGenerator: (req) => {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown'
      const body = (req.body ?? {}) as Record<string, unknown>
      const email = normalizeEmail(body.email) || 'anonymous'
      return `${clientIp}:login:${email}`
    },
  })

  const teamAdminRateLimiter = createRateLimiter({
    windowMs,
    maxRequests: config.teamAdminMax ?? 30,
    message: 'Too many team management requests. Please slow down and try again.',
    keyGenerator: (req) => {
      const authReq = req as AuthenticatedRequest
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown'
      return `${authReq.user?.id ?? clientIp}:team-admin`
    },
  })

  router.get(
    '/status',
    asyncHandler(async (_req, res) => {
      const userCount = await prisma.user.count()
      res.json({ setupRequired: userCount === 0, registrationEnabled: true })
    })
  )

  // Initial admin registration — permitted ONLY when no users exist yet; claims legacy business
  router.post(
    '/setup',
    setupRateLimiter,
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
        void logAppEvent({
          businessId: business.id,
          userId: user.id,
          category: 'AUTH',
          action: 'AUTH_SETUP',
          message: `Initialized workspace ${business.name} with primary administrator`,
          method: req.method,
          path: req.originalUrl,
          statusCode: 201,
        })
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
  router.post(
    '/register',
    registerRateLimiter,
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

      try {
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
        void logAppEvent({
          businessId: business.id,
          userId: user.id,
          category: 'AUTH',
          action: 'AUTH_SETUP',
          message: `Initialized workspace ${business.name} with primary administrator`,
          method: req.method,
          path: req.originalUrl,
          statusCode: 201,
        })
        res.status(201).json({ token, user: serializeUser(user, business.name) })
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new HttpError(409, `An account with email "${email}" already exists.`)
        }
        throw err
      }
    })
  )

  router.post(
    '/login',
    loginIpRateLimiter,
    loginAccountRateLimiter,
    asyncHandler(async (req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>
      const email = normalizeEmail(body.email)
      const password = typeof body.password === 'string' ? body.password : ''

      if (!email || !password) {
        throw new HttpError(400, 'Email and password are required.')
      }

      const user = await prisma.user.findUnique({
        where: { email },
        include: { business: { select: { name: true, isActive: true } } },
      })
      if (!user || !verifyPassword(password, user.passwordHash)) {
        void logAppEvent({
          businessId: user?.businessId ?? null,
          userId: user?.id ?? null,
          category: 'AUTH',
          level: 'WARN',
          action: 'AUTH_LOGIN_FAILED',
          message: `Failed sign-in attempt for ${email}`,
          method: req.method,
          path: req.originalUrl,
          statusCode: 401,
        })
        throw new HttpError(401, 'Invalid email or password.')
      }
      if (!user.business || !user.business.isActive) {
        throw new HttpError(403, 'Business workspace is inactive.')
      }

      const token = signAuthToken(user)
      void logAppEvent({
        businessId: user.businessId,
        userId: user.id,
        category: 'AUTH',
        action: 'AUTH_LOGIN_SUCCESS',
        message: `Signed in ${user.email} (${user.role})`,
        method: req.method,
        path: req.originalUrl,
        statusCode: 200,
      })
      res.json({ token, user: serializeUser(user, user.business.name) })
    })
  )

  router.post(
    '/logout',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      if (req.user) {
        await prisma.user.update({
          where: { id: req.user.id },
          data: { tokenVersion: { increment: 1 } },
        })
        void logAppEvent({
          businessId: req.user.businessId,
          userId: req.user.id,
          category: 'AUTH',
          action: 'AUTH_LOGOUT',
          message: `Signed out ${req.user.email} (session revoked)`,
          method: req.method,
          path: req.originalUrl,
          statusCode: 200,
        })
      }
      res.json({ ok: true })
    })
  )

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      res.json({ user: req.user })
    })
  )

  router.get(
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

  router.post(
    '/users',
    requireAuth,
    requireRole(UserRole.ADMIN),
    teamAdminRateLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const businessId = requireBusinessId(req)
      const body = (req.body ?? {}) as Record<string, unknown>
      const { name, email, password } = parseCredentials(body, true)
      const role = parseRole(body.role, UserRole.STAFF)

      const existing = await prisma.user.findUnique({
        where: { email },
        select: { id: true, businessId: true },
      })
      if (existing) {
        throw buildDuplicateEmailError(email, existing.businessId, businessId)
      }

      try {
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

        void logAppEvent({
          businessId,
          userId: req.user?.id,
          category: 'AUTH',
          action: 'TEAM_USER_CREATED',
          message: `Created ${created.role} team account ${created.email}`,
          method: req.method,
          path: req.originalUrl,
          statusCode: 201,
        })
        res.status(201).json(serializeUser(created))
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw buildDuplicateEmailError(email, '', businessId)
        }
        throw err
      }
    })
  )

  router.patch(
    '/users/:id/role',
    requireAuth,
    requireRole(UserRole.ADMIN),
    teamAdminRateLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const businessId = requireBusinessId(req)
      const targetId = String(req.params.id)
      const body = (req.body ?? {}) as Record<string, unknown>
      const nextRole = parseRole(body.role)

      const target = await findBusinessTeamMember(targetId, businessId)
      if (target.id === req.user?.id && nextRole !== UserRole.ADMIN) {
        throw new HttpError(
          400,
          'You cannot demote your own administrator account.'
        )
      }

      if (target.role === nextRole) {
        res.json(serializeUser(target))
        return
      }

      const updated = await prisma.$transaction(async (tx) => {
        if (target.role === UserRole.ADMIN && nextRole !== UserRole.ADMIN) {
          const adminCount = await tx.user.count({
            where: { businessId, role: UserRole.ADMIN },
          })
          if (adminCount <= 1) {
            throw new HttpError(
              409,
              'At least one administrator account must remain in this business.'
            )
          }
        }

        return tx.user.update({
          where: { id: target.id },
          data: {
            role: nextRole,
            tokenVersion: { increment: 1 },
          },
          include: { business: { select: { name: true } } },
        })
      })

      void logAppEvent({
        businessId,
        userId: req.user?.id,
        category: 'AUTH',
        action: 'TEAM_ROLE_UPDATED',
        message: `Updated ${updated.email} role to ${updated.role}`,
        method: req.method,
        path: req.originalUrl,
        statusCode: 200,
      })

      res.json(serializeUser(updated))
    })
  )

  router.post(
    '/users/:id/reset-password',
    requireAuth,
    requireRole(UserRole.ADMIN),
    teamAdminRateLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const businessId = requireBusinessId(req)
      const targetId = String(req.params.id)
      const body = (req.body ?? {}) as Record<string, unknown>
      const newPassword = parsePassword(body.password)

      const target = await findBusinessTeamMember(targetId, businessId)
      const updated = await prisma.user.update({
        where: { id: target.id },
        data: {
          passwordHash: hashPassword(newPassword),
          tokenVersion: { increment: 1 },
        },
        include: { business: { select: { name: true } } },
      })

      void logAppEvent({
        businessId,
        userId: req.user?.id,
        category: 'AUTH',
        action: 'TEAM_PASSWORD_RESET',
        message: `Reset password for ${updated.email} (sessions revoked)`,
        method: req.method,
        path: req.originalUrl,
        statusCode: 200,
      })

      res.json({ ok: true, user: serializeUser(updated) })
    })
  )

  router.delete(
    '/users/:id',
    requireAuth,
    requireRole(UserRole.ADMIN),
    teamAdminRateLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const businessId = requireBusinessId(req)
      const targetId = String(req.params.id)
      const target = await findBusinessTeamMember(targetId, businessId)

      if (target.id === req.user?.id) {
        throw new HttpError(
          400,
          'You cannot delete your own active administrator account.'
        )
      }

      await prisma.$transaction(async (tx) => {
        if (target.role === UserRole.ADMIN) {
          const adminCount = await tx.user.count({
            where: { businessId, role: UserRole.ADMIN },
          })
          if (adminCount <= 1) {
            throw new HttpError(
              409,
              'At least one administrator account must remain in this business.'
            )
          }
        }

        const deleted = await tx.user.deleteMany({
          where: { id: target.id, businessId },
        })
        if (deleted.count === 0) {
          throw new HttpError(404, 'Team member not found.')
        }
      })

      void logAppEvent({
        businessId,
        userId: req.user?.id,
        category: 'AUTH',
        action: 'TEAM_USER_DELETED',
        message: `Removed team account ${target.email}`,
        method: req.method,
        path: req.originalUrl,
        statusCode: 204,
      })

      res.status(204).send()
    })
  )

  return router
}

export const authRouter = createAuthRouter()
