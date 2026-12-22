import { numberFormat } from './money'

/** Percent on a 0–100 scale. Reserve 0% and 100% for actual sample endpoints. */
export function formatSimulationRate(rate: number, locale: string, target?: number): string {
  const percent = numberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
  // A rounded near miss must agree with the planner's qualification decision.
  if (target !== undefined && rate < target && Math.round(rate * 10) / 10 >= target) {
    return (
      '<' +
      numberFormat(locale, { style: 'percent', maximumFractionDigits: 10 }).format(target / 100)
    )
  }
  if (rate > 0 && rate < 0.1) return '<' + percent.format(0.001)
  if (rate < 100 && rate > 99.9) return '>' + percent.format(0.999)
  return percent.format(rate / 100)
}

/** Two rates from different assumptions, in whole percent: a tenth would
 * claim a precision the assumptions do not have. 0% and 100% stay reserved
 * for rates that really are at the end of the scale. */
export function formatSimulationRateRange(rates: readonly number[], locale: string): string {
  const number = numberFormat(locale, { maximumFractionDigits: 0 })
  const percent = numberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
  const whole = (rate: number) =>
    rate <= 0 ? 0 : rate >= 100 ? 100 : Math.min(99, Math.max(1, Math.round(rate)))
  const low = whole(Math.min(...rates))
  const high = whole(Math.max(...rates))
  const end = percent.format(high / 100)
  return low === high ? end : number.format(low) + '–' + end
}

type ChangeMessage = 'points' | 'smallGain' | 'smallLoss'

/** A nonzero difference must retain its direction even when it rounds to zero. */
export function formatSimulationRateDelta(
  delta: number,
  locale: string,
  translate: (key: ChangeMessage, args: { value: string }) => string
): string {
  if (delta === 0) return '±0'
  const number = numberFormat(locale, { maximumFractionDigits: 1 })
  const magnitude = Math.abs(delta)
  if (Math.round(magnitude * 10) === 0) {
    return translate(delta > 0 ? 'smallGain' : 'smallLoss', { value: number.format(0.1) })
  }
  return translate('points', { value: (delta > 0 ? '+' : '−') + number.format(magnitude) })
}

/** Subtracting two rates can place a half tenth just below its boundary.
 * Round gains and losses symmetrically at the precision of the samples. */
export function roundedPointTenth(delta: number) {
  const tenths = Math.round(Math.abs(delta) * 10 + 1e-10)
  return tenths ? (Math.sign(delta) * tenths) / 10 : 0
}

/** Preserve a measured direction in narrow labels. Extra digits appear
 * only when a tenth would read zero (one path in up to 20,000 runs). */
export function formatCompactPointChange(delta: number, locale: string, fixedZero = false) {
  if (delta === 0)
    return fixedZero ? '±' + numberFormat(locale, { minimumFractionDigits: 1 }).format(0) : '±0'
  if (Math.abs(delta) < 0.001)
    return (delta > 0 ? '↑' : '↓') + '<' + numberFormat(locale, {}).format(0.01)
  const rounded = roundedPointTenth(delta)
  const magnitude = Math.abs(rounded || delta)
  const places = rounded ? 1 : magnitude < 0.01 - 1e-10 ? 3 : 2
  const number = numberFormat(locale, {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  })
  return (delta > 0 ? '+' : '−') + number.format(magnitude)
}
