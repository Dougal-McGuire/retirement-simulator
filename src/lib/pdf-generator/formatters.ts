import {
  compactCurrencyOptions,
  fullCurrencyOptions,
  type EuroOptions,
} from '@/lib/utils/numberFormat'

const numberFormatters = new Map<string, Intl.NumberFormat>()
const dateFormatters = new Map<string, Intl.DateTimeFormat>()

export const nbsp = '\u00a0'
export const nnbsp = '\u202f'

type FormatterOptions = Intl.NumberFormatOptions | Intl.DateTimeFormatOptions

function formatterKey(locale: string, options: FormatterOptions): string {
  const pairs = Object.entries(options as Record<string, unknown>)
  return `${locale}:${pairs.map(([key, value]) => `${key}=${String(value)}`).join('|')}`
}

function getNumberFormatter(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = formatterKey(locale, options)
  const cached = numberFormatters.get(key)
  if (cached) return cached
  const instance = new Intl.NumberFormat(locale, options)
  numberFormatters.set(key, instance)
  return instance
}

function getDateFormatter(
  locale: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = formatterKey(locale, options)
  const cached = dateFormatters.get(key)
  if (cached) return cached
  const instance = new Intl.DateTimeFormat(locale, options)
  dateFormatters.set(key, instance)
  return instance
}

export function fmtCurrency(
  value: number,
  locale: string = 'de-DE',
  options?: EuroOptions
): string {
  const formatted = getNumberFormatter(locale, fullCurrencyOptions(value, options)).format(value)

  if (locale.startsWith('de')) {
    return formatted.replace(`${nbsp}€`, `${nnbsp}€`)
  }
  return formatted
}

/** Do not round a small, measured shortfall down to a zero on the report. */
export function fmtMonthlyGap(value: number, locale: string) {
  return value > 0 && value < 0.01
    ? '<' + fmtCurrency(0.01, locale, { cents: true })
    : fmtCurrency(value, locale, { cents: true })
}

export function fmtNumber(
  value: number,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number; locale?: string }
): string {
  const locale = options?.locale ?? 'de-DE'
  return getNumberFormatter(locale, {
    minimumFractionDigits: options?.minimumFractionDigits ?? 0,
    maximumFractionDigits: options?.maximumFractionDigits ?? 0,
  }).format(value)
}

export function fmtPercent(
  value: number,
  maximumFractionDigits = 1,
  locale: string = 'de-DE'
): string {
  const normalized = Math.abs(value) > 1 ? value / 100 : value
  return fmtRatioPercent(normalized, maximumFractionDigits, locale)
}

/** Entered rates are always fractions. Keep their precision in every place
 * the report identifies an assumption, even when output rates are rounded. */
export function fmtInputRate(value: number, minimumFractionDigits: number, locale = 'de-DE') {
  return formatPercent(value, locale, minimumFractionDigits, Math.max(minimumFractionDigits, 5))
}

/**
 * Percent for ratios that may legitimately exceed 100% (coverage, withdrawal
 * and share figures). Unlike `fmtPercent` it never second-guesses the unit:
 * the input is always a fraction, so 1.1 renders as 110%, not 1%.
 */
export function fmtRatioPercent(
  value: number,
  maximumFractionDigits = 0,
  locale: string = 'de-DE'
): string {
  return formatPercent(value, locale, maximumFractionDigits, maximumFractionDigits)
}

function formatPercent(
  value: number,
  locale: string,
  minimumFractionDigits: number,
  maximumFractionDigits: number
) {
  const formatted = getNumberFormatter(locale, {
    style: 'percent',
    maximumFractionDigits,
    minimumFractionDigits,
  }).format(value)

  if (locale.startsWith('de')) {
    return formatted.replace(`${nbsp}%`, `${nnbsp}%`)
  }
  return formatted
}

export function fmtSuccessMetric(
  count: number,
  trials: number,
  rate: number,
  locale: string = 'de-DE'
): string {
  const normalizedRate = Math.abs(rate) > 1 ? rate / 100 : rate
  const percent = fmtPercent(normalizedRate, 1, locale)
  return `${fmtNumber(count, { locale })}/${fmtNumber(trials, { locale })} (${percent})`
}

/**
 * Compact currency for chart axes and dense labels.
 * en-US: €1.2M / €450K — de-DE: 1,2 Mio. € / 450.000 €
 */
export function fmtCompactCurrency(value: number, locale: string = 'de-DE'): string {
  // German has no short form for thousands, so a six-figure amount renders in
  // full — and one decimal on it ("856.841,3 €") is spurious precision.
  const formatted = getNumberFormatter(locale, compactCurrencyOptions(value, locale)).format(value)

  if (locale.startsWith('de')) {
    return formatted.replace(`${nbsp}€`, `${nnbsp}€`)
  }
  return formatted
}

/**
 * Long, human-readable date for covers and headers.
 * en-US: August 7, 2026 — de-DE: 7. August 2026
 */
export function fmtDateLong(value: string | Date, locale: string = 'de-DE'): string {
  const date = value instanceof Date ? value : new Date(value)
  return getDateFormatter(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export function fmtDate(value: string | Date, locale: string = 'de-DE'): string {
  const date = value instanceof Date ? value : new Date(value)
  return getDateFormatter(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}
