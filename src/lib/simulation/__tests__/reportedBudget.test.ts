import { DEFAULT_PARAMS as plan, WITHDRAWAL_STRATEGIES } from '@/types'
import { applyCashFlows } from '../cashFlows'
import { runMonteCarloSimulation as run } from '../engine'
import { dependableSpending, reportedBudget } from '../budgetBreakdown'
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

describe('dependable spending beside the success rate', () => {
  it('reports what nine in ten paths kept up every year, and that amount passes its own test', () => {
    const result = run(plan)
    const spending = dependableSpending(result.shortfallDetails, 0)!
    expect(spending).toMatchObject({ target: 62900 / 12, minimum: false, met: false })
    // The rate alone reads as safe while a weak path lives on far less.
    expect(result.successRate).toBeGreaterThan(90)
    expect(spending.amount).toBeLessThan(0.6 * spending.target)

    const check = run({ ...plan, lifestyleFloorMonthlyReal: spending.amount })
    const next = run({ ...plan, lifestyleFloorMonthlyReal: spending.amount + 0.01 })
    expect(reportedBudget(check)!.held).toBeGreaterThanOrEqual(450)
    expect(reportedBudget(next)!.held).toBeLessThan(450)
  })

  it('says the budget holds when nine in ten paths fund it, and follows a set minimum', () => {
    const steady = { ...plan, withdrawalStrategy: 'fixedReal' as const, currentAssets: 3_000_000 }
    expect(dependableSpending(run(steady).shortfallDetails, 0)).toMatchObject({ met: true })

    const low = run({ ...plan, lifestyleFloorMonthlyReal: 1000 })
    expect(dependableSpending(low.shortfallDetails, 1000)).toMatchObject({
      target: 1000,
      minimum: true,
      met: true,
    })
    expect(dependableSpending(undefined, 0)).toBeNull()
  })
})
