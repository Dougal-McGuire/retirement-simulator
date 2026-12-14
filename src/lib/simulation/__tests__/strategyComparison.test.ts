import { DEFAULT_PARAMS, type SimulationParams } from '@/types'
import { runMonteCarloSimulation } from '../engine'
import {
  baselineMonthlySpending,
  buildPlannedSpendingPaths,
  summarizeStrategyOutcome,
} from '../spendingCorridor'
import {
  budgetYears,
  comparisonBudget,
  summarizeComparison,
  spendingAt,
  coverageAtAge,
} from '../strategyComparison'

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

describe('the cash equivalent of spending in a single year', () => {
  const result = runMonteCarloSimulation(plan)

  it('reads the nominal distribution directly at the selected age without changing the real figures', () => {
    const comparison = summarizeComparison(result)
    const { spendingPercentiles, spendingPercentilesReal } = result
    for (const [index, age] of result.ages.entries()) {
      if (age < plan.retirementAge) {
        expect(comparison.nominal.has(age)).toBe(false)
        continue
      }
      expect(comparison.nominal.get(age)).toEqual({
        p10: spendingPercentiles.p10[index],
        median: spendingPercentiles.p50[index],
        p90: spendingPercentiles.p90[index],
      })
      expect(spendingAt(comparison, age).typicalMedianMonthly).toBe(
        spendingPercentilesReal!.p50[index]
      )
    }
    expect(comparison.nominal.has(plan.endAge + 1)).toBe(false)
  })

  it('preserves zero spending and omits the row when a percentile is missing', () => {
    const age = plan.retirementAge
    const index = result.ages.indexOf(age)
    const nominal = result.spendingPercentiles
    const p50 = [...nominal.p50]
    p50[index] = 0
    p50[index + 1] = Number.NaN
    const comparison = summarizeComparison({ ...result, spendingPercentiles: { ...nominal, p50 } })
    expect(comparison.nominal.get(age)?.median).toBe(0)
    expect(comparison.nominal.has(age + 1)).toBe(false)
    expect(comparison.nominal.has(age + 2)).toBe(true)
  })

  it('omits dual figures for a result without separate real amounts', () => {
    const comparison = summarizeComparison({ ...result, spendingPercentilesReal: undefined })
    expect(comparison.nominal.size).toBe(0)
  })
})

it('relates each age to the full budget test without inferring coverage from a spending percentile', () => {
  const target = comparisonBudget(plan)
  const row = summarizeComparison(
    runMonteCarloSimulation({
      ...plan,
      simulationRuns: 500,
      withdrawalStrategy: 'vanguardDynamic',
      lifestyleFloorMonthlyReal: target,
    })
  )
  expect(row.budget?.held).toBe(19)
  expect(coverageAtAge(row, 60, target)).toEqual({
    held: 500,
    paths: 500,
    rate: 100,
    meanMonthlyGapReal: null,
  })
  expect(coverageAtAge(row, 78, target)).toMatchObject({ held: 245, paths: 500, rate: 49 })
  expect(coverageAtAge(row, 78, target)?.meanMonthlyGapReal).toBeCloseTo(1165.74, 2)
  expect(coverageAtAge(row, 78, target + 0.01)).toBeNull()
  for (const age of [null, 59, 91, 60.5]) expect(coverageAtAge(row, age, target)).toBeNull()
  expect(coverageAtAge({ ...row, budget: null }, 78, target)).toBeNull()
  expect(
    coverageAtAge({ ...row, budget: { ...row.budget!, byAge: undefined } }, 78, target)
  ).toBeNull()
  const bad = { ...row.budget!, byAge: { 78: { affectedPaths: 482, meanMonthlyGapReal: 50 } } }
  expect(coverageAtAge({ ...row, budget: bad }, 78, target)).toBeNull()
})

it('distinguishes the year with most missed budgets from the largest mean shortfall and uses the earliest tie', () => {
  const target = comparisonBudget(plan)
  const rule = summarizeComparison(
    runMonteCarloSimulation({
      ...plan,
      simulationRuns: 500,
      withdrawalStrategy: 'vanguardDynamic',
      lifestyleFloorMonthlyReal: target,
    })
  )
  const series = budgetYears(rule, target)!
  expect(series.rows[0]).toMatchObject({ age: 60, missed: 0, held: 500, meanMonthlyGapReal: null })
  expect(series.common).toMatchObject({ age: 63, missed: 464 })
  expect(series.worst?.age).toBe(90)
  expect(series.worst?.meanMonthlyGapReal).toBeCloseTo(1792.24, 2)
  const tie = { affectedPaths: 1, meanMonthlyGapReal: 20 }
  const other = {
    ...rule,
    budget: { ...rule.budget!, affectedPaths: 1, held: 499, byAge: { 75: tie, 68: tie } },
  }
  expect(budgetYears(other, target)?.common?.age).toBe(68)
  expect(budgetYears(other, target)?.worst?.age).toBe(68)
  expect(budgetYears(rule, target + 1)).toBeNull()
  expect(budgetYears({ ...rule, budget: null }, target)).toBeNull()
  expect(budgetYears({ ...rule, budget: { ...rule.budget!, byAge: {} } }, target)).toBeNull()
})

it('leaves the two shortfall shortcuts empty when no budget was missed', () => {
  const rule = summarizeComparison(
    runMonteCarloSimulation({
      ...plan,
      currentAssets: 50_000_000,
      withdrawalStrategy: 'fixedReal',
      lifestyleFloorMonthlyReal: 100,
    })
  )
  const series = budgetYears(rule, 100)!
  expect(series.common).toBeNull()
  expect(series.worst).toBeNull()
  expect(series.rows.every((row) => row.missed === 0 && row.held === plan.simulationRuns)).toBe(
    true
  )
})
