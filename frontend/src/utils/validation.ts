import type { KeyboardEvent } from 'react'

export const MAX_NUMERIC_VALUE = 9_999_999

export interface FrontendNumberValidation {
  fieldName: string
  min?: number
  max?: number
  maxDecimals?: number
  integerOnly?: boolean
}

export function blockInvalidNumberKeys(event: KeyboardEvent<HTMLInputElement>) {
  if (['e', 'E', '+', '-'].includes(event.key)) {
    event.preventDefault()
  }
}

export function validateNumberInput(
  raw: string | number,
  options: FrontendNumberValidation
): { ok: true; value: number } | { ok: false; error: string } {
  const {
    fieldName,
    min = 0,
    max = MAX_NUMERIC_VALUE,
    maxDecimals = 2,
    integerOnly = false,
  } = options

  const str = typeof raw === 'number' ? String(raw) : raw.trim()
  if (!str || /[eE+]/.test(str)) {
    return { ok: false, error: `Please enter a valid number for ${fieldName}.` }
  }

  const num = Number(str)
  if (!Number.isFinite(num)) {
    return { ok: false, error: `Please enter a valid number for ${fieldName}.` }
  }
  if (num < min) {
    return {
      ok: false,
      error:
        min === 1
          ? `${fieldName} must be at least 1.`
          : min > 0
            ? `${fieldName} must be greater than 0.`
            : `${fieldName} cannot be negative.`,
    }
  }
  if (num > max) {
    return {
      ok: false,
      error: `${fieldName} cannot exceed ${max.toLocaleString('en-IN')}.`,
    }
  }
  if (integerOnly && !Number.isInteger(num)) {
    return { ok: false, error: `${fieldName} must be a whole number.` }
  }

  const factor = 10 ** maxDecimals
  const rounded = Math.round(num * factor) / factor
  if (Math.abs(num - rounded) > 1e-6) {
    return {
      ok: false,
      error: `${fieldName} can have at most ${maxDecimals} decimal place${maxDecimals === 1 ? '' : 's'}.`,
    }
  }

  return { ok: true, value: integerOnly ? Math.trunc(rounded) : rounded }
}

/**
 * Strips raw technical/database/network internals so end users always see calm, actionable wording.
 */
export function sanitizeUserError(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const msg = raw.trim()
  if (!msg) return fallback

  if (
    /(failed to fetch|networkerror|network request failed|econnrefused|enotfound|etimedout|load failed|unable to reach|database|postgres|prisma|p\d{4}|sql|internal server error|request failed \(5\d\d\)|500 internal)/i.test(
      msg
    )
  ) {
    if (/(failed to fetch|network|econnrefused|enotfound|etimedout|load failed|connect)/i.test(msg)) {
      return 'Unable to connect right now. Please try again.'
    }
    return 'Something went wrong. Please try again.'
  }

  if (/validationerror/i.test(msg)) {
    return 'Please enter valid information.'
  }

  return msg
}
