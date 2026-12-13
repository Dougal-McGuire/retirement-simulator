import type { SimulationResults } from '@/types'
import { coverageAt, spendingCoverage } from '@/components/workspace/coverage'

/** These are the engine’s monthly percentiles of paid spending, already
 * expressed in the selected units. Never relabel a nominal amount as real. */
export function comparisonSpending(results: SimulationResults, displayReal: boolean) {
  return {
    ages: results.ages,
    retirementAge: results.params.retirementAge,
    amounts: displayReal ? results.spendingPercentilesReal : results.spendingPercentiles,
    coverage: spendingCoverage(results),
  }
}

export type ComparisonSpending = ReturnType<typeof comparisonSpending>

export function spendingAtAge(series: ComparisonSpending, age: number) {
  const index = series.ages.indexOf(age)
  if (index < 0) return { kind: 'outside' } as const
  if (age < series.retirementAge) return { kind: 'before', age: series.retirementAge } as const
  const row = series.coverage && coverageAt(series.coverage, age)
  return {
    kind: 'retired',
    p10: series.amounts?.p10[index] ?? null,
    p50: series.amounts?.p50[index] ?? null,
    covered: row?.covered ?? null,
    paths: row ? series.coverage!.paths : null,
    rate: row?.rate ?? null,
  } as const
}

/** The shortcuts land inside the chart's current zoom and within the
 * retirement years of every displayed plan. */
export function commonRetirement(plans: ComparisonSpending[], start: number, end: number) {
  if (!plans.length || plans.some(({ ages }) => !ages.length)) return null
  const from = Math.max(start, ...plans.map((plan) => Math.max(plan.retirementAge, plan.ages[0])))
  const to = Math.min(end, ...plans.map((plan) => plan.ages.at(-1)!))
  return from <= to ? { from, to } : null
}
