import type { SpendingCorridorPoint } from '@/lib/simulation/spendingCorridor'

export type CorridorRate = 'ruleWithdrawalRate' | 'withdrawalRateMean'
export type CorridorScale = 'focus' | 'full'

/** Choose on the complete timeline, before zooming. A legacy result without
 * rule rates must use the gross series everywhere, including the scale. */
export function corridorRate(points: readonly SpendingCorridorPoint[]): CorridorRate {
  return points.every((point) => point.ruleWithdrawalRate != null)
    ? 'ruleWithdrawalRate'
    : 'withdrawalRateMean'
}

/** Four equal intervals with labels the currency formatter can represent. */
function axisLimit(peak: number) {
  const minimum = (peak * 1.06) / 4
  const base = 10 ** Math.floor(Math.log10(minimum))
  const step =
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find((factor) => factor * base >= minimum) ?? 10
  return 4 * step * base
}

export function yearPosition(index: number, count: number) {
  return count < 2 ? 50 : (index * 100) / (count - 1)
}

export function valuePosition(value: number, limit: number) {
  return 100 - (value / limit) * 100
}

type Value = number | null
const coordinate = (value: number) => Number(value.toFixed(3))

/** Unitless 100×100 SVG paths. The viewBox clips a high ceiling at the
 * actual crossing between years. Clamping samples would draw a false
 * horizontal line at the top. Null samples split a line or an area. */
function path(upper: Value[], max: number, lower?: number[]) {
  let d = ''
  let start = 0
  const xy = (i: number, v: number) =>
    `${coordinate(yearPosition(i, upper.length))},${coordinate(valuePosition(v, max))}`
  for (let i = 0; i < upper.length; i++) {
    const value = upper[i]
    if (value === null) {
      start = i + 1
      continue
    }
    d += (i === start ? 'M' : 'L') + xy(i, value)
    if (lower && upper[i + 1] == null) {
      for (let j = i; j >= start; j--) d += 'L' + xy(j, lower[j])
      d += 'Z'
    }
  }
  return d
}

export function corridorPlot(
  points: readonly SpendingCorridorPoint[],
  rateKey: CorridorRate,
  scale: CorridorScale
) {
  const high = points.map((point) => point.spending_p90)
  const low = points.map((point) => point.spending_p10)
  const median = points.map((point) => point.spending_p50)
  const floor = points.map((point) => point.floor)
  const ceiling = points.map((point) => point.ceiling)
  const income = points.map((point) => point.fundedByIncome)
  const rate = points.map((point) => point[rateKey])
  const peak = (values: Value[]) =>
    values.reduce<number>((value, next) => Math.max(value, next ?? 0), 0)
  const ceilingPeak = peak(ceiling)
  const moneyMax = axisLimit(
    Math.max(4, peak(high), peak(income), peak(floor), scale === 'full' ? ceilingPeak : 0)
  )
  const highestRate = peak(rate)
  const rateMax = highestRate > 0 ? axisLimit(highestRate) : null

  return {
    moneyMax,
    rateMax,
    clipped: ceilingPeak > moneyMax,
    median: path(median, moneyMax),
    band: path(high, moneyMax, low),
    floor: path(floor, moneyMax),
    ceiling: path(ceiling, moneyMax),
    income: path(
      income,
      moneyMax,
      points.map(() => 0)
    ),
    rate: rateMax === null ? '' : path(rate, rateMax),
  }
}

export type CorridorPlot = ReturnType<typeof corridorPlot>
