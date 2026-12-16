import type { NextFunction, Request, Response } from 'express'
import { UserRole } from '@prisma/client'
import { serializeUser, type SerializedUser, verifyAuthToken } from '../lib/auth.js'
import { HttpError } from '../lib/httpError.js'
import { prisma } from '../lib/prisma.js'

export interface AuthenticatedRequest extends Request {
  user?: SerializedUser
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization ?? ''
    if (!authHeader.startsWith('Bearer ')) {
      throw new HttpError(401, 'Authentication required. Please sign in.')
    }
    const token = authHeader.slice('Bearer '.length).trim()
    if (!token) {
      throw new HttpError(401, 'Authentication required. Please sign in.')
    }

    const claims = verifyAuthToken(token)
    const user = await prisma.user.findUnique({
      where: { id: claims.sub },
      include: {
        business: {
          select: { id: true, name: true, isActive: true },
        },
      },
    })
    if (!user) {
      throw new HttpError(401, 'User account no longer exists. Please sign in again.')
    }
    if (
      user.tokenVersion !== claims.tokenVersion ||
      user.businessId !== claims.businessId
    ) {
      throw new HttpError(401, 'Session has been signed out or revoked. Please sign in again.')
    }
    if (!user.business || !user.business.isActive) {
      throw new HttpError(403, 'Business workspace is inactive.')
    }

    req.user = serializeUser(user, user.business.name)
    next()
  } catch (err) {
    next(err)
  }
}

export function requireBusinessId(req: AuthenticatedRequest): string {
  if (!req.user || !req.user.businessId) {
    throw new HttpError(401, 'Authentication required.')
  }
  return req.user.businessId
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new HttpError(401, 'Authentication required.'))
      return
    }
    if (!roles.includes(req.user.role)) {
      next(
        new HttpError(
          403,
          'Forbidden: administrator permission is required for this action.'
        )
      )
      return
    }
    next()
  }
}
