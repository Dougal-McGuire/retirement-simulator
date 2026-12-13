/**
 * Locale-aware helpers for text inputs that show thousands grouping while the
 * user types (e.g. `630.000` in de-DE, `630,000` in en-US) while the surrounding
 * form keeps working with plain numbers.
 *
 * All functions are pure so they can be unit tested without a DOM.
 */

export interface NumberSeparators {
  group: string
  decimal: string
}

const FALLBACK_SEPARATORS: NumberSeparators = { group: ',', decimal: '.' }

/** Resolve the group/decimal separators a locale uses for plain numbers. */
export function getNumberSeparators(locale: string): NumberSeparators {
  try {
    const parts = new Intl.NumberFormat(locale).formatToParts(12345.6)
    const group = parts.find((part) => part.type === 'group')?.value
    const decimal = parts.find((part) => part.type === 'decimal')?.value
    return {
      group: group ?? FALLBACK_SEPARATORS.group,
      decimal: decimal ?? FALLBACK_SEPARATORS.decimal,
    }
  } catch {
    return FALLBACK_SEPARATORS
  }
}

/**
 * Reduce a user-typed string to the characters that carry meaning: an optional
 * leading minus, digits and at most one decimal separator (normalised to `.`).
 * Group separators and other characters are dropped for caret mapping only.
 * Never parse a submitted amount this way. See `normalizedAmount`.
 */
export function stripGrouping(raw: string, separators: NumberSeparators): string {
  const negative = raw.trim().startsWith('-')
  let digits = ''
  let decimal = ''
  let seenDecimal = false

  for (const char of raw) {
    if (char >= '0' && char <= '9') {
      if (seenDecimal) decimal += char
      else digits += char
      continue
    }
    // Accept both the locale separator and the ASCII dot/comma so pasted values
    // and numeric keypads both work.
    const isDecimal =
      char === separators.decimal || ((char === '.' || char === ',') && char !== separators.group)
    if (isDecimal && !seenDecimal) {
      seenDecimal = true
    }
  }

  const sign = negative ? '-' : ''
  if (!seenDecimal) return `${sign}${digits}`
  return `${sign}${digits}.${decimal}`
}

// A single ambiguous separator before three digits is a thousands
// separator only in the active locale. With cents or several groups, the
// grouping itself identifies the notation (1.250,50 and 1,250.50).
const groupedInteger = /^[1-9]\d{0,2}([., ])\d{3}(?:\1\d{3})*$/

/** Convert a complete entry to plain digits and an optional decimal point.
 * Reject malformed input as a whole. Dropping punctuation, a sign or stray
 * text could turn a refusal into a very different but plausible amount. */
export function normalizedAmount(
  raw: string,
  separators: NumberSeparators,
  maximumFractionDigits: 0 | 2
): string | null {
  // Keep the numeric token distinct from the optional currency and sign.
  // Pasted columns or separate lines must never be treated as one number.
  const source = raw.trim().replace(/[\u00a0\u202f]/g, ' ')
  const match =
    /^([+−-])? *(?:(€|EUR) *(?:([+−-]) *)?)?([\d.,](?:[\d., ]*[\d.,])?)(?: *(€|EUR))?$/i.exec(
      source
    )
  if (!match) return null
  const [, leading, prefix, following, text, suffix] = match
  if ((leading && following) || (prefix && suffix)) return null
  const negative = [leading, following].some((sign) => sign === '−' || sign === '-')
  if (!/\d/.test(text)) return null

  let whole = text
  let fraction: string | null = null
  const group = groupedInteger.exec(text)?.[1]
  const last = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','))
  const groupedOnly = group && (group === separators.group || text.indexOf(group) !== last)
  if (last !== -1 && !groupedOnly) {
    whole = text.slice(0, last) || '0'
    fraction = text.slice(last + 1)
    if (!/^\d{0,2}$/.test(fraction) || whole.includes(text[last])) return null
    if (maximumFractionDigits === 0 && /[1-9]/.test(fraction)) return null
  }
  if (!/^\d+$/.test(whole)) {
    if (!groupedInteger.test(whole)) return null
    whole = whole.replace(/[., ]/g, '')
  }
  if (!Number.isSafeInteger(Number(whole + (fraction ?? '')))) return null
  return (negative ? '-' : '') + whole + (fraction === null ? '' : '.' + fraction)
}

/** Parse an entered amount. Empty, partial or malformed inputs stay unknown. */
export function parseGroupedNumber(
  raw: string,
  separators: NumberSeparators,
  maximumFractionDigits: 0 | 2 = 2
): number {
  const value = normalizedAmount(raw, separators, maximumFractionDigits)
  return value === null ? NaN : Number(value)
}

/**
 * Format a normalised numeric string for display, adding thousands grouping to
 * the integer part while preserving what the user is mid-way through typing
 * (a trailing decimal separator and trailing zeros are kept).
 */
export function formatGroupedDraft(
  normalised: string,
  locale: string,
  separators: NumberSeparators,
  maximumFractionDigits = 2
): string {
  if (!normalised || normalised === '-') return normalised

  const negative = normalised.startsWith('-')
  const unsigned = negative ? normalised.slice(1) : normalised
  const [intPart = '', fractionPartRaw] = unsigned.split('.')
  const hasDecimal = unsigned.includes('.')
  const fractionPart = (fractionPartRaw ?? '').slice(0, maximumFractionDigits)

  let grouped: string
  if (intPart === '') {
    grouped = ''
  } else {
    try {
      grouped = new Intl.NumberFormat(locale, {
        maximumFractionDigits: 0,
        useGrouping: true,
      }).format(Number(intPart))
    } catch {
      grouped = intPart
    }
  }

  const sign = negative ? '-' : ''
  if (!hasDecimal) return `${sign}${grouped}`
  return `${sign}${grouped}${separators.decimal}${fractionPart}`
}

/** Convenience: format a number for display in a grouped text input. */
export function formatGroupedValue(
  value: number,
  locale: string,
  separators: NumberSeparators,
  maximumFractionDigits = 2
): string {
  if (!Number.isFinite(value)) return ''
  const normalised = String(value)
  return formatGroupedDraft(normalised, locale, separators, maximumFractionDigits)
}

/** Slider labels use at most two decimal places. Avoid exposing values
 * such as 7.000000000000001 on the thumb when converting 0.07. */
export function sliderPercent(rate: number) {
  return Math.round(rate * 10_000) / 100
}

/** A signed percentage as typed or copied from a portfolio. No thousands grouping. */
export function parsePercentInput(raw: string): number {
  const token = raw.trim().replace(/\s*%$/, '').replace(/^−/, '-').replace(',', '.')
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(token) ? Number(token) : NaN
}

/** Count the characters that survive `stripGrouping` — used for caret mapping. */
export function countSignificantChars(raw: string, separators: NumberSeparators): number {
  return stripGrouping(raw, separators).replace('-', '').length
}

/**
 * Map a caret position expressed in "significant characters" back to an index
 * in the formatted string, so reformatting while typing does not send the caret
 * to the end of the field.
 */
export function caretIndexForSignificant(
  formatted: string,
  significant: number,
  separators: NumberSeparators
): number {
  if (significant <= 0) {
    // Keep the caret after a leading minus sign.
    return formatted.startsWith('-') ? 1 : 0
  }
  let seen = 0
  for (let index = 0; index < formatted.length; index += 1) {
    const char = formatted[index]
    const isSignificant = (char >= '0' && char <= '9') || char === separators.decimal
    if (isSignificant) {
      seen += 1
      if (seen === significant) return index + 1
    }
  }
  return formatted.length
}

export interface EuroOptions {
  /** 'auto' keeps cents on user-entered amounts while leaving whole euros compact. */
  cents?: boolean | 'auto'
}

export function fullCurrencyOptions(
  value: number,
  { cents = false }: EuroOptions = {}
): Intl.NumberFormatOptions {
  const withCents = cents === 'auto' ? !Number.isInteger(value) : cents
  const digits = withCents ? 2 : 0
  return {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }
}

/**
 * Options for a "compact" money figure that stays compact in every locale.
 *
 * `notation: 'compact'` is a request, not a promise: German has no short form
 * for thousands, so 856,841 € renders in full — and `maximumFractionDigits: 1`
 * then puts a decimal on a six-figure number ("856.841,3 €"), which reads as
 * spurious precision on a projection. When the locale does not actually
 * abbreviate a value, fall back to whole euros.
 */
export function compactCurrencyOptions(
  value: number,
  locale: string,
  currency = 'EUR'
): Intl.NumberFormatOptions {
  const base: Intl.NumberFormatOptions = { style: 'currency', currency }
  let abbreviates = false
  try {
    abbreviates = new Intl.NumberFormat(locale, {
      ...base,
      notation: 'compact',
      maximumFractionDigits: 1,
    })
      .formatToParts(value)
      .some((part) => part.type === 'compact')
  } catch {
    abbreviates = false
  }

  return abbreviates
    ? { ...base, notation: 'compact', maximumFractionDigits: 1, minimumFractionDigits: 0 }
    : { ...base, maximumFractionDigits: 0, minimumFractionDigits: 0 }
}
