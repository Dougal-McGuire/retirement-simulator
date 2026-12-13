import type { ShortfallSummary, YearlyShortfall } from '@/types'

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
