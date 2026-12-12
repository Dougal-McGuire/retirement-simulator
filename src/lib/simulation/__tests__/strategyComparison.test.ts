import { DEFAULT_PARAMS, type SimulationParams } from '@/types'
import { runMonteCarloSimulation } from '../engine'
import {
  baselineMonthlySpending,
  buildPlannedSpendingPaths,
  summarizeStrategyOutcome,
} from '../spendingCorridor'
import { comparisonBudget, summarizeComparison, spendingAt } from '../strategyComparison'

const plan: SimulationParams = { ...DEFAULT_PARAMS, simulationRuns: 60 }

describe('comparing the same retirement years and budget across rules', () => {
  it('uses the exact retirement budget until the plan specifies a minimum', () => {
    const target = comparisonBudget(plan)
    expect(target).toBeCloseTo(3700 + 18500 / 12, 8)
    expect(comparisonBudget({ ...plan, lifestyleFloorMonthlyReal: 3100 })).toBe(3100)
    expect(comparisonBudget({ ...plan, cashFlows: [] })).toBe(0)
    const result = runMonteCarloSimulation({
      ...plan,
      withdrawalStrategy: 'fixedReal',
      lifestyleFloorMonthlyReal: target,
    })
    const budget = summarizeComparison(result).budget!
    expect(budget.held).toBeGreaterThan(0)
    expect(budget.held).toBe(budget.paths - result.shortfallDetails!.lifestyle!.affectedPaths)
    expect(budget.rate).toBeCloseTo((100 * budget.held) / budget.paths)
  })

  it('separates keeping a budget every year from funding flexible withdrawals', () => {
    const result = runMonteCarloSimulation({ ...plan, lifestyleFloorMonthlyReal: 20000 })
    const comparison = summarizeComparison(result)
    expect(comparison.summary.successRate).toBeGreaterThan(0)
    expect(comparison.budget).toMatchObject({
      target: 20000,
      held: 0,
      rate: 0,
      medianFirstAge: plan.retirementAge,
    })
    expect(comparison.budget!.medianMonthlyGapReal).toBeGreaterThan(0)
    const noTarget = summarizeComparison(runMonteCarloSimulation(plan))
    expect(noTarget.budget).toBeNull()
    expect(noTarget.summary).toEqual(comparison.summary)
    expect(noTarget.years).toEqual(comparison.years)
  })

  it('keeps cohort statistics for gaps and the actual number of historical start years', () => {
    const result = runMonteCarloSimulation({
      ...plan,
      marketModel: 'historical',
      lifestyleFloorMonthlyReal: 1,
      withdrawalStrategy: 'fixedReal',
      currentAssets: 10_000_000,
    })
    const budget = summarizeComparison(result).budget!
    expect(budget.paths).toBe(result.shortfallDetails!.paths)
    expect(budget.paths).not.toBe(plan.simulationRuns)
    expect(budget.held).toBe(budget.paths)
    expect(budget.rate).toBe(100)
    expect(budget.medianMonthlyGapReal).toBeNull()
    expect(budget.medianFirstAge).toBeNull()
    expect(budget.medianAffectedYears).toBeNull()
  })

  it('reads real funded spending, floor and spread at any retirement age without changing lifetime figures', () => {
    const result = runMonteCarloSimulation({
      ...plan,
      lifestyleFloorMonthlyReal: baselineMonthlySpending(plan),
    })
    const comparison = summarizeComparison(result)
    const original = summarizeStrategyOutcome(result.params, result)
    expect(spendingAt(comparison, null)).toEqual(original)
    const planned = buildPlannedSpendingPaths(result.params, result.ages)
    const real = result.spendingPercentilesReal!
    for (const age of [plan.retirementAge, 74, plan.endAge]) {
      const index = result.ages.indexOf(age)
      const row = spendingAt(comparison, age)
      expect(row).toEqual({
        ...original,
        referenceAge: age,
        typicalRangeP10: real.p10[index],
        typicalMedianMonthly: real.p50[index],
        typicalRangeP90: real.p90[index],
        guaranteedFloor: planned.floor[index],
        volatilityRatio: real.p10[index] > 0 ? real.p90[index] / real.p10[index] : null,
      })
    }
    expect(spendingAt(comparison, plan.retirementAge - 1)).toEqual(original)
  })
})
