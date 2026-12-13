import type { ShortfallDetails, SimulationParams, SimulationResults } from '@/types'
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

/** The engine counts the intersection directly. Legacy-only failures are
 * part of the funded row, but the result does not say which budget column
 * they belong to. Keep that adjustment separate from the four cells. */
export function budgetBreakdown(details: ShortfallDetails) {
  const {
    paths,
    lifestyle,
    funding,
    bequestOnlyPaths: bequestOnly,
    fundedPathsBelowLifestyleFloor: fundedBelow,
  } = details
  if (!lifestyle || paths <= 0) return null
  const gaps = funding.affectedPaths
  const funded = paths - gaps
  const gapBelow = lifestyle.affectedPaths - fundedBelow
  const counts = {
    fundedHeld: funded - fundedBelow,
    fundedBelow,
    gapHeld: gaps - gapBelow,
    gapBelow,
    funded,
    gaps,
    bequestOnly,
    successful: funded - bequestOnly,
  }
  return Object.values(counts).every((count) => Number.isSafeInteger(count) && count >= 0)
    ? counts
    : null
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

/** Keep only the real series the table can show. No worker run or estimate
 * from the annual percentiles is needed when changing the displayed age. */
export function summarizeComparison(result: SimulationResults) {
  const { params, ages } = result
  const retirement = Math.max(params.retirementAge, params.currentAge)
  const spent = result.spendingPercentilesReal ?? result.spendingPercentiles
  const planned = buildPlannedSpendingPaths(params, ages)
  const summary = summarizeStrategyOutcome(params, result, planned)
  const years = new Map<number, StrategyOutcomeMetrics>()
  ages.forEach((age, index) => {
    if (age < retirement) return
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
  return { summary, years, budget: budgetOutcome(result) }
}

export type ComparisonResult = ReturnType<typeof summarizeComparison>
export type BudgetResult = NonNullable<ComparisonResult['budget']>

export function spendingAt(result: ComparisonResult, age: number | null): StrategyOutcomeMetrics {
  return age === null ? result.summary : (result.years.get(age) ?? result.summary)
}
