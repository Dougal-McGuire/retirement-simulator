import type { ShortfallSummary, YearlyShortfall, BudgetLevel } from '@/types'

/** Three observations per affected path and running totals per age. No per-path history leaves the engine. */
export class ShortfallDistribution {
  private firstAges: number[] = []
  private affectedYears: number[] = []
  private averageMonthlyGaps: number[] = []
  private atHorizon = 0
  private readonly yearsByAge = new Map<number, { count: number; real: number; nominal?: number }>()

  private firstAge = 0
  private years = 0
  private totalMonthlyGap = 0

  recordYear(age: number, monthlyGap: number, isFinalYear: boolean, nominal?: number) {
    // Each run visits a given age once. A later gap still counts at
    // its own age, even on a path previously marked as underfunded.
    const year = this.yearsByAge.get(age)
    if (year) {
      year.count++
      year.real += monthlyGap
      if (year.nominal !== undefined) {
        year.nominal = nominal === undefined ? undefined : year.nominal + nominal
      }
    } else {
      this.yearsByAge.set(age, { count: 1, real: monthlyGap, nominal })
    }
    if (this.years === 0) this.firstAge = age
    this.years++
    this.totalMonthlyGap += monthlyGap
    if (isFinalYear) this.atHorizon++
  }

  endPath() {
    if (this.years === 0) return false
    this.firstAges.push(this.firstAge)
    this.affectedYears.push(this.years)
    this.averageMonthlyGaps.push(this.totalMonthlyGap / this.years)
    this.years = 0
    this.totalMonthlyGap = 0
    return true
  }

  summary(percentile: (values: number[], p: number) => number): ShortfallSummary {
    const median = (values: number[]) => (values.length ? percentile(values, 50) : null)
    const byAge: Record<number, YearlyShortfall> = {}
    for (const [age, { count, real, nominal }] of this.yearsByAge) {
      byAge[age] = {
        affectedPaths: count,
        meanMonthlyGapReal: real / count,
        ...(nominal !== undefined && { meanMonthlyGapNominal: nominal / count }),
      }
    }
    return {
      byAge,
      affectedPaths: this.firstAges.length,
      atHorizon: this.atHorizon,
      medianFirstAge: median(this.firstAges),
      medianAffectedYears: median(this.affectedYears),
      medianMonthlyGapReal: median(this.averageMonthlyGaps),
    }
  }
}

/** Use exactly the comparison from the lifestyle test, including its
 * tolerance for converting nominal, inflation-linked payments back to
 * today's euros. A budget must be realizable to a whole cent. */
export const BUDGET_TOLERANCE = 0.000001

/** For each requested share, return the highest threshold actually met
 * every year by at least that many paths. A percentile interpolated between
 * observations could lose the last required path. Count ties in full. */
export function budgetLevels(minima: readonly number[]): BudgetLevel[] | undefined {
  if (!minima.length) return undefined
  const descending: number[] = []
  for (const value of minima) {
    if (!Number.isFinite(value) || value < 0) return undefined
    let cents = Math.floor((value + BUDGET_TOLERANCE) * 100)
    if (!Number.isSafeInteger(cents)) return undefined
    // Resolve boundary roundoff in the same direction as a new budget test.
    if (cents / 100 - value > BUDGET_TOLERANCE) cents--
    if ((cents + 1) / 100 - value <= BUDGET_TOLERANCE) cents++
    if (!Number.isSafeInteger(cents) || cents < 0 || (cents + 1) / 100 - value <= BUDGET_TOLERANCE)
      return undefined
    descending.push(cents)
  }
  descending.sort((a, b) => b - a)
  return [50, 75, 80, 85, 90, 95, 99, 100].map((percent) => {
    const required = Math.ceil((descending.length * percent) / 100)
    const cents = descending[required - 1]
    let held = required
    while (held < descending.length && descending[held] === cents) held++
    return { percent, cents, held }
  })
}
