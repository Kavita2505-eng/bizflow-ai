import crypto from 'node:crypto'
import type { User, UserRole } from '@prisma/client'
import { env } from '../config/env.js'
import { HttpError } from './httpError.js'

export interface AuthTokenClaims {
  sub: string
  email: string
  role: UserRole
  businessId: string
  tokenVersion: number
  iat: number
  exp: number
}

export interface SerializedUser {
  id: string
  email: string
  name: string
  role: UserRole
  businessId: string
  businessName: string
}

export function serializeUser(
  user: User & { business?: { name: string } | null },
  businessName?: string
): SerializedUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    businessId: user.businessId,
    businessName: businessName ?? user.business?.name ?? 'BizFlow Business',
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':')
  if (parts.length !== 2) return false
  const [salt, expectedHex] = parts
  if (!salt || !expectedHex) return false

  try {
    const derived = crypto.scryptSync(password, salt, 64)
    const expected = Buffer.from(expectedHex, 'hex')
    if (derived.length !== expected.length) return false
    return crypto.timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}

function getJwtSecret(): string {
  if (env.jwtSecret.length < 32) {
    throw new HttpError(
      500,
      'Authentication is not configured on the server (missing or short JWT_SECRET).'
    )
  }
  return env.jwtSecret
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url')
}

export function signAuthToken(
  user: Pick<User, 'id' | 'email' | 'role' | 'businessId' | 'tokenVersion'>
): string {
  const secret = getJwtSecret()
  const now = Math.floor(Date.now() / 1000)
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = toBase64Url(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      businessId: user.businessId,
      tokenVersion: user.tokenVersion,
      iat: now,
      exp: now + env.jwtExpiresInSeconds,
    })
  )
  const signingInput = `${header}.${payload}`
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64url')
  return `${signingInput}.${signature}`
}

export function verifyAuthToken(token: string): AuthTokenClaims {
  const secret = getJwtSecret()
  const parts = token.split('.')
  if (parts.length !== 3) {
    throw new HttpError(401, 'Invalid authentication token.')
  }

  const [headerB64, payloadB64, sigB64] = parts
  if (!headerB64 || !payloadB64 || !sigB64) {
    throw new HttpError(401, 'Invalid authentication token.')
  }

  const signingInput = `${headerB64}.${payloadB64}`
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest()
  const providedSig = Buffer.from(sigB64, 'base64url')

  if (
    expectedSig.length !== providedSig.length ||
    !crypto.timingSafeEqual(expectedSig, providedSig)
  ) {
    throw new HttpError(401, 'Invalid or tampered authentication token.')
  }

  let header: { alg?: string }
  let claims: Partial<AuthTokenClaims>
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'))
    claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  } catch {
    throw new HttpError(401, 'Malformed authentication token.')
  }

  if (header.alg !== 'HS256') {
    throw new HttpError(401, 'Unsupported token algorithm.')
  }

  const now = Math.floor(Date.now() / 1000)
  if (
    !claims.sub ||
    !claims.businessId ||
    typeof claims.tokenVersion !== 'number' ||
    !claims.exp ||
    claims.exp <= now
  ) {
    throw new HttpError(401, 'Authentication session expired. Please sign in again.')
  }

  return claims as AuthTokenClaims
}
