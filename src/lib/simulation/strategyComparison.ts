import type { SimulationParams, SimulationResults } from '@/types'
import { budgetBreakdown } from './budgetBreakdown'
import { observedSuccessPercent } from './context'
import {
  baselineMonthlySpending,
  buildPlannedSpendingPaths,
  summarizeStrategyOutcome,
  type StrategyOutcomeMetrics,
} from './spendingCorridor'

// A displayed €5,242 can mean €5,241.666… in the plan. Rounding the test
// amount up could turn a fully covered, fixed real budget into a miss.
export function comparisonBudget(params: SimulationParams): number {
  return params.lifestyleFloorMonthlyReal > 0
    ? params.lifestyleFloorMonthlyReal
    : baselineMonthlySpending(params)
}

function budgetOutcome({ params, shortfallDetails }: SimulationResults) {
  const target = params.lifestyleFloorMonthlyReal
  if (!target || !shortfallDetails?.lifestyle || !shortfallDetails.paths) return null
  const { paths, lifestyle } = shortfallDetails
  const held = paths - lifestyle.affectedPaths
  return {
    ...lifestyle,
    target,
    paths,
    held,
    rate: observedSuccessPercent(held, paths),
    breakdown: budgetBreakdown(shortfallDetails),
  }
}

type MonthlyAmounts = { p10: number; median: number; p90: number }

/** Rules are ranked on purchasing power. A particular year also has a
 * nominal distribution in the engine output. Keep that separate from the
 * real averages and floors and avoid estimating it from inflation. */
export function summarizeComparison(result: SimulationResults) {
  const { params, ages } = result
  const retirement = Math.max(params.retirementAge, params.currentAge)
  const spent = result.spendingPercentilesReal ?? result.spendingPercentiles
  const planned = buildPlannedSpendingPaths(params, ages)
  const summary = summarizeStrategyOutcome(params, result, planned)
  const years = new Map<number, StrategyOutcomeMetrics>()
  const nominal = new Map<number, MonthlyAmounts>()
  ages.forEach((age, index) => {
    if (age < retirement) return
    if (result.spendingPercentilesReal) {
      const { p10, p50, p90 } = result.spendingPercentiles
      const amounts = { p10: p10[index], median: p50[index], p90: p90[index] }
      if (Object.values(amounts).every(Number.isFinite)) nominal.set(age, amounts)
    }
    const p10 = spent.p10[index]
    const p90 = spent.p90[index]
    years.set(age, {
      ...summary,
      referenceAge: age,
      typicalRangeP10: p10,
      typicalMedianMonthly: spent.p50[index],
      typicalRangeP90: p90,
      guaranteedFloor: planned.floor[index],
      volatilityRatio: p10 > 0 ? p90 / p10 : null,
    })
  })
  return { summary, years, nominal, budget: budgetOutcome(result) }
}

export type ComparisonResult = ReturnType<typeof summarizeComparison>
export type BudgetResult = NonNullable<ComparisonResult['budget']>

export function spendingAt(result: ComparisonResult, age: number | null): StrategyOutcomeMetrics {
  return age === null ? result.summary : (result.years.get(age) ?? result.summary)
}

/** A per-year test uses all paths at that age, including paths that
 * recovered. The whole-period test is the stricter intersection. */
export function coverageAtAge(result: ComparisonResult, age: number | null, target: number | null) {
  const budget = result.budget
  if (age === null || !result.years.has(age) || !budget?.byAge || budget.target !== target)
    return null
  const { paths, byAge } = budget
  const gap = byAge[age]
  const affected = gap?.affectedPaths ?? 0
  const held = paths - affected
  if (
    !Number.isSafeInteger(paths) ||
    paths <= 0 ||
    !Number.isSafeInteger(affected) ||
    affected < 0 ||
    held < budget.held
  )
    return null
  if (gap && (!affected || !Number.isFinite(gap.meanMonthlyGapReal) || gap.meanMonthlyGapReal <= 0))
    return null
  return {
    held,
    paths,
    rate: observedSuccessPercent(held, paths),
    meanMonthlyGapReal: gap?.meanMonthlyGapReal ?? null,
  }
}

/** A shortfall can be large in a year with few affected paths or
 * small in the most common year. Keep both measures in today’s euros
 * and use the same path count for each rule. */
export function budgetYears(result: ComparisonResult, target: number) {
  const rows: (NonNullable<ReturnType<typeof coverageAtAge>> & { age: number; missed: number })[] =
    []
  type Point = (typeof rows)[number]
  let common: Point | null = null
  let worst: Point | null = null
  for (const age of result.years.keys()) {
    const reading = coverageAtAge(result, age, target)
    if (!reading) return null
    const row = { ...reading, age, missed: reading.paths - reading.held }
    if (row.missed > (common?.missed ?? 0)) common = row
    if ((row.meanMonthlyGapReal ?? 0) > (worst?.meanMonthlyGapReal ?? 0)) worst = row
    rows.push(row)
  }
  if (!rows.length || (!common && result.budget?.affectedPaths)) return null
  return { rows, common, worst, ages: rows.map((row) => row.age) }
}
