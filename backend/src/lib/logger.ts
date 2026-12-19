import type { AICapability, AIRequestStatus, LogCategory, LogLevel, Prisma } from '@prisma/client'
import { prisma } from './prisma.js'

const SENSITIVE_KEY_PATTERN = /(password|hash|token|secret|authorization|apikey|api_key|cookie|credential)/i
const SECRET_VALUE_PATTERN = /(sk-or-[A-Za-z0-9_-]+|postgres(?:ql)?:\/\/[^\s]+|Bearer\s+[A-Za-z0-9._-]+)/gi

export function redactSensitiveText(input: string, maxLen = 400): string {
  return input.replace(SECRET_VALUE_PATTERN, '[REDACTED]').slice(0, maxLen)
}

export function sanitizeLogMetadata(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value
  if (depth > 4) return '[TRUNCATED]'
  if (typeof value === 'string') return redactSensitiveText(value, 300)
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeLogMetadata(item, depth + 1))
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, val] of Object.entries(value as Record<string, unknown>).slice(0, 25)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]'
      } else {
        out[key] = sanitizeLogMetadata(val, depth + 1)
      }
    }
    return out
  }
  return String(value).slice(0, 120)
}

export interface LogAppEventInput {
  businessId?: string | null
  userId?: string | null
  category: LogCategory
  level?: LogLevel
  action: string
  message: string
  method?: string | null
  path?: string | null
  statusCode?: number | null
  metadata?: unknown
}

/**
 * Records a structured application event into PostgreSQL safely without throwing on log write errors.
 */
export async function logAppEvent(input: LogAppEventInput): Promise<void> {
  try {
    const delegate = (prisma as unknown as { appLog?: { create?: (args: unknown) => Promise<unknown> } }).appLog
    if (!delegate || typeof delegate.create !== 'function') {
      return
    }
    const cleanMetadata =
      input.metadata !== undefined
        ? (sanitizeLogMetadata(input.metadata) as Prisma.InputJsonValue)
        : undefined

    await delegate.create({
      data: {
        businessId: input.businessId ?? null,
        userId: input.userId ?? null,
        category: input.category,
        level: input.level ?? 'INFO',
        action: input.action.slice(0, 100),
        message: redactSensitiveText(input.message, 500),
        method: input.method?.slice(0, 12) ?? null,
        path: input.path?.slice(0, 200) ?? null,
        statusCode: input.statusCode ?? null,
        ...(cleanMetadata !== undefined ? { metadata: cleanMetadata } : {}),
      },
    })
  } catch (err) {
    console.error('Failed to persist AppLog:', err instanceof Error ? err.message : 'Unknown error')
  }
}

export interface LogAIUsageInput {
  requestId: string
  businessId: string
  userId?: string | null
  model: string
  provider: string
  capability: AICapability
  inputTokens: number | null
  outputTokens: number | null
  inputPricePerMillion: number | null
  outputPricePerMillion: number | null
  status: AIRequestStatus
  httpStatus?: number | null
  durationMs: number
  errorDetails?: string | null
}

function roundCost(value: number): number {
  return Math.round(value * 100_000_000) / 100_000_000
}

/**
 * Computes exact AI token costs when provider pricing and usage counts exist,
 * storing NULL rather than inventing numbers when unavailable.
 */
export function computeTokenCosts(
  inputTokens: number | null,
  outputTokens: number | null,
  inputPricePerMillion: number | null,
  outputPricePerMillion: number | null
): {
  inputCost: number | null
  outputCost: number | null
  totalCost: number | null
} {
  const inputCost =
    inputTokens !== null && inputPricePerMillion !== null
      ? roundCost((inputTokens / 1_000_000) * inputPricePerMillion)
      : null
  const outputCost =
    outputTokens !== null && outputPricePerMillion !== null
      ? roundCost((outputTokens / 1_000_000) * outputPricePerMillion)
      : null
  const totalCost =
    inputCost !== null && outputCost !== null
      ? roundCost(inputCost + outputCost)
      : null

  return { inputCost, outputCost, totalCost }
}

export async function logAIUsage(input: LogAIUsageInput): Promise<void> {
  try {
    const delegate = (prisma as unknown as { aIUsageLog?: { create?: (args: unknown) => Promise<unknown> } }).aIUsageLog
    if (!delegate || typeof delegate.create !== 'function') {
      return
    }
    const { inputCost, outputCost, totalCost } = computeTokenCosts(
      input.inputTokens,
      input.outputTokens,
      input.inputPricePerMillion,
      input.outputPricePerMillion
    )

    await delegate.create({
      data: {
        requestId: input.requestId,
        businessId: input.businessId,
        userId: input.userId ?? null,
        model: input.model,
        provider: input.provider,
        capability: input.capability,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        inputPricePerMillion: input.inputPricePerMillion,
        outputPricePerMillion: input.outputPricePerMillion,
        inputCost,
        outputCost,
        totalCost,
        status: input.status,
        httpStatus: input.httpStatus ?? null,
        durationMs: Math.max(0, Math.trunc(input.durationMs)),
        errorDetails: input.errorDetails ? redactSensitiveText(input.errorDetails, 400) : null,
      },
    })
  } catch (err) {
    console.error('Failed to persist AIUsageLog:', err instanceof Error ? err.message : 'Unknown error')
  }
}
