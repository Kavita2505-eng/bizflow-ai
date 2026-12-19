import { HttpError } from './httpError.js'

export const MAX_NUMERIC_VALUE = 9_999_999

export interface NumberValidationOptions {
  fieldName: string
  min?: number
  max?: number
  maxDecimals?: number
  integerOnly?: boolean
}

/**
 * Formats sequential business order codes starting from ODR-0001.
 */
export function formatOrderCode(sequenceNumber: number): string {
  const safeSeq = Math.max(1, Math.trunc(sequenceNumber))
  return `ODR-${String(safeSeq).padStart(4, '0')}`
}

/**
 * Strictly validates numeric user input across quantities, prices, and amounts:
 * rejects NaN, Infinity, scientific notation, negatives (unless allowed),
 * excess decimals, and values exceeding 7 digits (9,999,999).
 */
export function parseValidatedNumber(
  raw: unknown,
  options: NumberValidationOptions
): number {
  const {
    fieldName,
    min = 0,
    max = MAX_NUMERIC_VALUE,
    maxDecimals = 2,
    integerOnly = false,
  } = options

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed || /[eE+]/.test(trimmed)) {
      throw new HttpError(400, `Please enter a valid number for ${fieldName}.`)
    }
  } else if (typeof raw !== 'number') {
    throw new HttpError(400, `Please enter a valid number for ${fieldName}.`)
  }

  const num = Number(raw)
  if (!Number.isFinite(num)) {
    throw new HttpError(400, `Please enter a valid number for ${fieldName}.`)
  }
  if (num < min) {
    throw new HttpError(
      400,
      min === 1
        ? `${fieldName} must be at least 1.`
        : min > 0
          ? `${fieldName} must be greater than 0.`
          : `${fieldName} cannot be negative.`
    )
  }
  if (num > max) {
    throw new HttpError(
      400,
      `${fieldName} cannot exceed ${max.toLocaleString('en-IN')}.`
    )
  }
  if (integerOnly && !Number.isInteger(num)) {
    throw new HttpError(400, `${fieldName} must be a whole number.`)
  }

  const factor = 10 ** maxDecimals
  const rounded = Math.round(num * factor) / factor
  if (Math.abs(num - rounded) > 1e-6) {
    throw new HttpError(
      400,
      `${fieldName} can have at most ${maxDecimals} decimal place${maxDecimals === 1 ? '' : 's'}.`
    )
  }

  return integerOnly ? Math.trunc(rounded) : rounded
}
