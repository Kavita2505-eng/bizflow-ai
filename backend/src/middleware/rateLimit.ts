import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../lib/httpError.js'

interface RateLimitOptions {
  windowMs: number
  maxRequests: number
  message: string
  keyGenerator?: (req: Request) => string
}

export function createRateLimiter({
  windowMs,
  maxRequests,
  message,
  keyGenerator,
}: RateLimitOptions) {
  const hitsByKey = new Map<string, number[]>()

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now()
    const cutoff = now - windowMs
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown'
    const key = keyGenerator
      ? keyGenerator(req)
      : `${clientIp}:${req.baseUrl}${req.path}`

    const existing = hitsByKey.get(key) ?? []
    const recent = existing.filter((ts) => ts > cutoff)

    res.setHeader('X-RateLimit-Limit', String(maxRequests))

    if (recent.length >= maxRequests) {
      const oldest = recent[0]
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
      res.setHeader('X-RateLimit-Remaining', '0')
      res.setHeader('Retry-After', String(retryAfterSec))
      next(new HttpError(429, message))
      return
    }

    recent.push(now)
    hitsByKey.set(key, recent)
    res.setHeader(
      'X-RateLimit-Remaining',
      String(Math.max(0, maxRequests - recent.length))
    )

    if (hitsByKey.size > 5000) {
      for (const [k, timestamps] of hitsByKey.entries()) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          hitsByKey.delete(k)
        }
      }
    }

    next()
  }
}
