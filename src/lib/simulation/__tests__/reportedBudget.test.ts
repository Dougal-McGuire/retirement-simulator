import { DEFAULT_PARAMS as plan, WITHDRAWAL_STRATEGIES } from '@/types'
import { applyCashFlows } from '../cashFlows'
import { runMonteCarloSimulation as run } from '../engine'
import { reportedBudget } from '../budgetBreakdown'
import { comparisonBudget, summarizeComparison } from '../strategyComparison'

it('separates the initial budget from spending under a flexible rule, without setting a minimum', () => {
  const result = run(plan)
  expect(result.params.lifestyleFloorMonthlyReal).toBe(0)
  expect(result.shortfallDetails?.lifestyle).toBeNull()
  expect(result.shortfallDetails?.fundedPathsBelowLifestyleFloor).toBe(0)
  expect(result.successRate).toBe(91)
  const budget = reportedBudget(result)!
  expect(budget).toMatchObject({
    target: 62900 / 12,
    paths: 500,
    held: 19,
    affectedPaths: 481,
    rate: 3.8,
    breakdown: { funded: 455, fundedBelow: 436 },
  })
  expect(budget.byAge?.[78]?.affectedPaths).toBe(255)
  expect(summarizeComparison(result).budget).toBeNull()
  expect(reportedBudget({ ...result, shortfallDetails: undefined })).toBeNull()
  expect(
    reportedBudget({
      ...result,
      shortfallDetails: { ...result.shortfallDetails!, startingBudget: undefined },
    })
  ).toBeNull()
  expect(
    reportedBudget({ ...result, shortfallDetails: { ...result.shortfallDetails!, paths: 10 } })
  ).toBeNull()
})

it.each(WITHDRAWAL_STRATEGIES)(
  'matches a separate full-precision budget test for %s including scheduled expenses and a fixed-euro bill',
  (withdrawalStrategy) => {
    const cashFlows = plan.cashFlows.map((flow) =>
      flow.id === 'health' ? { ...flow, inflationLinked: false } : flow
    )
    cashFlows.push({
      id: 'roof',
      name: 'Roof',
      kind: 'expense',
      frequency: 'once',
      amount: 34000,
      startAge: 60,
    })
    const params = applyCashFlows({ ...plan, cashFlows, simulationRuns: 123, withdrawalStrategy })
    expect(comparisonBudget(params)).toBeCloseTo(
      62900 / 12 - 1300 + 1300 / Math.pow(1 + plan.averageInflation, 5),
      6
    )
    const actual = run(params)
    const reference = run({
      ...actual.params,
      lifestyleFloorMonthlyReal: comparisonBudget(actual.params),
    })
    const { levels, ...expected } = reportedBudget(reference)!
    expect(levels?.length).toBeGreaterThan(0)
    expect(reportedBudget(actual)).toEqual(expected)
    expect(actual.successRate).toBe(reference.successRate)
    expect(actual.assetPercentiles).toEqual(reference.assetPercentiles)
    expect(actual.cashFlowMeans).toEqual(reference.cashFlowMeans)
    expect(actual.spendingPercentiles).toEqual(reference.spendingPercentiles)
  }
)

it('uses a set minimum exactly, and keeps the bequest condition distinct', () => {
  const result = run({ ...plan, lifestyleFloorMonthlyReal: 2500, legacyTargetReal: 1000000 })
  expect(result.shortfallDetails?.startingBudget).toBeUndefined()
  expect(reportedBudget(result)).toEqual(summarizeComparison(result).budget)
  expect(reportedBudget(result)).toMatchObject({
    target: 2500,
    held: 447,
    breakdown: { bequestOnly: 312, fundedBelow: 9 },
  })
})
