import { DEFAULT_PARAMS, type SimulationParams } from '@/types'
import { budgetLevels } from '../shortfalls'
import { runMonteCarloSimulation } from '../engine'
import { applyCashFlows } from '../cashFlows'

const plan = (overrides: Partial<SimulationParams> = {}) =>
  applyCashFlows({
    ...DEFAULT_PARAMS,
    currentAge: 60,
    retirementAge: 60,
    endAge: 63,
    legalRetirementAge: 67,
    currentAssets: 0,
    annualSavings: 0,
    monthlyPension: 0,
    averageROI: 0,
    roiVolatility: 0,
    averageInflation: 0,
    inflationVolatility: 0,
    capitalGainsTax: 0,
    simulationRuns: 1,
    customExpenses: [],
    oneTimeIncomes: [],
    withdrawalStrategy: 'fixedReal',
    cashFlows: [
      { id: 'living', kind: 'expense', name: 'Living', frequency: 'monthly', amount: 100 },
    ],
    ...overrides,
  })

it('counts only underfunded years, including a gap that returns in the final year', () => {
  const params = plan()
  const result = runMonteCarloSimulation(
    plan({
      cashFlows: [
        ...params.cashFlows,
        {
          id: 'temporary',
          kind: 'income',
          name: 'Temporary income',
          frequency: 'monthly',
          amount: 100,
          startAge: 61,
          endAge: 62,
        },
      ],
    }),
    { sampler: { nextGrowthFactor: () => 1, nextInflationFactor: () => 1.5 } }
  )
  expect(result.shortfallDetails?.funding).toEqual({
    affectedPaths: 1,
    atHorizon: 1,
    medianFirstAge: 60,
    medianAffectedYears: 2,
    medianMonthlyGapReal: 100,
    byAge: {
      60: { affectedPaths: 1, meanMonthlyGapReal: 100, meanMonthlyGapNominal: 100 },
      63: { affectedPaths: 1, meanMonthlyGapReal: 100, meanMonthlyGapNominal: 337.5 },
    },
  })
})

it('excludes fully funded paths from the gap medians and identifies bequest-only failures', () => {
  const result = runMonteCarloSimulation(
    plan({
      currentAssets: 1200,
      endAge: 60,
      simulationRuns: 3,
      legacyTargetReal: 100,
    }),
    { sampler: { nextGrowthFactor: (_i, run) => [1, 0.5, 0.2][run], nextInflationFactor: () => 1 } }
  )
  expect(result.shortfallDetails).toMatchObject({
    paths: 3,
    bequestOnlyPaths: 1,
    funding: { affectedPaths: 2, medianMonthlyGapReal: 65 },
  })
})

it('can meet every requested payment while missing an independent lifestyle floor', () => {
  const params = plan({
    currentAssets: 100_000,
    dsWithdrawalRate: 0.04,
    endAge: 60,
    withdrawalStrategy: 'percentOfPortfolio',
    lifestyleFloorMonthlyReal: 500,
  })
  const result = runMonteCarloSimulation(
    plan({
      ...params,
      cashFlows: [
        ...params.cashFlows,
        {
          id: 'repair',
          kind: 'expense',
          name: 'Repair',
          frequency: 'once',
          startAge: 60,
          amount: 6000,
        },
      ],
    })
  )
  expect(result.successRate).toBe(100)
  expect(result.shortfallDetails?.funding.affectedPaths).toBe(0)
  expect(result.shortfallDetails?.funding.medianFirstAge).toBeNull()
  expect(result.shortfallDetails?.fundedPathsBelowLifestyleFloor).toBe(1)
  expect(result.shortfallDetails?.lifestyle?.affectedPaths).toBe(1)
  expect(result.shortfallDetails?.lifestyle?.medianMonthlyGapReal).toBeCloseTo(500 - 4000 / 12)
  expect(result.shortfallDetails?.lifestyle?.levels?.find((row) => row.percent === 90)).toEqual({
    percent: 90,
    cents: 33333,
    held: 1,
  })
})

it('ignores working years for lifestyle, respects the funding tolerance and distinguishes recovery', () => {
  const params = plan({
    currentAge: 59,
    currentAssets: 0,
    endAge: 60,
    lifestyleFloorMonthlyReal: 99,
  })
  const result = runMonteCarloSimulation(
    plan({
      ...params,
      cashFlows: [
        ...params.cashFlows,
        { id: 'bill', kind: 'expense', name: 'Bill', frequency: 'once', startAge: 59, amount: 900 },
        {
          id: 'salary',
          kind: 'income',
          name: 'Income',
          frequency: 'monthly',
          startAge: 60,
          amount: 99,
        },
      ],
    })
  )
  expect(result.shortfallDetails?.funding).toEqual({
    affectedPaths: 1,
    atHorizon: 0,
    medianFirstAge: 59,
    medianAffectedYears: 1,
    medianMonthlyGapReal: 75,
    byAge: { 59: { affectedPaths: 1, meanMonthlyGapReal: 75, meanMonthlyGapNominal: 75 } },
  })
  expect(result.shortfallDetails?.lifestyle?.affectedPaths).toBe(0)
  expect(runMonteCarloSimulation(plan()).shortfallDetails?.lifestyle).toBeNull()
})

it('gives equal weight to a path with one bad year and a path with three', () => {
  const result = runMonteCarloSimulation(
    plan({ currentAssets: 1200, endAge: 62, simulationRuns: 2 }),
    {
      sampler: {
        nextGrowthFactor: (year, run) => (year === 0 ? [0.5, 2][run] : 1),
        nextInflationFactor: () => 1,
      },
    }
  )
  const funding = result.shortfallDetails?.funding
  expect(funding).toMatchObject({ affectedPaths: 2, medianFirstAge: 61, medianAffectedYears: 2 })
  expect(funding?.medianMonthlyGapReal).toBeCloseTo(((50 + 100 + 100) / 3 + 100) / 2)
})

it('keeps the affected amount separate from the mean across all paths and includes repeat years', () => {
  const result = runMonteCarloSimulation(
    plan({ currentAssets: 1200, endAge: 61, simulationRuns: 4 }),
    {
      sampler: {
        nextGrowthFactor: (year, run) => (year === 0 ? [0.2, 0.5, 0.995, 3][run] : 1),
        nextInflationFactor: () => 1,
      },
    }
  )
  // The first-year €6 miss on the third path is below the funding threshold.
  expect(result.cashFlowMeans![0].shortfall).toBeCloseTo((960 + 600 + 6) / 4)
  expect(result.shortfallDetails!.funding.byAge).toEqual({
    60: { affectedPaths: 2, meanMonthlyGapReal: 65, meanMonthlyGapNominal: 65 },
    61: { affectedPaths: 3, meanMonthlyGapReal: 100, meanMonthlyGapNominal: 100 },
  })
  expect(result.shortfallDetails!.funding.affectedPaths).toBe(3)
})

it('counts monthly minimum misses after retirement independently of funding gaps', () => {
  const results = runMonteCarloSimulation(
    plan({
      currentAge: 59,
      currentAssets: 100000,
      simulationRuns: 3,
      endAge: 61,
      lifestyleFloorMonthlyReal: 150,
    })
  )
  expect(results.shortfallDetails!.funding.byAge).toEqual({})
  expect(results.shortfallDetails!.lifestyle?.byAge).toEqual({
    60: { affectedPaths: 3, meanMonthlyGapReal: 50 },
    61: { affectedPaths: 3, meanMonthlyGapReal: 50 },
  })
})

it('finds the last whole cent covered in enough paths, counting every tie', () => {
  const values = [150, 100.0099999, 100.01, 100.01, 0, 100.00999, 0]
  const levels = budgetLevels(values)
  expect(levels?.find((row) => row.percent === 50)).toEqual({ percent: 50, cents: 10001, held: 4 })
  expect(levels?.find((row) => row.percent === 75)).toEqual({ percent: 75, cents: 0, held: 7 })
  expect(levels?.map((row) => row.percent)).toEqual([50, 75, 80, 85, 90, 95, 99, 100])
  for (const { percent, cents, held } of levels!) {
    const covered = (amount: number) =>
      values.filter((min) => amount / 100 - min <= 0.000001).length
    expect(held).toBe(covered(cents))
    expect(held * 100).toBeGreaterThanOrEqual(percent * values.length)
    expect(covered(cents + 1) * 100).toBeLessThan(percent * values.length)
  }
  expect(budgetLevels([])).toBeUndefined()
  for (const invalid of [-1, Number.POSITIVE_INFINITY, NaN, Number.MAX_SAFE_INTEGER]) {
    expect(budgetLevels([1, invalid])).toBeUndefined()
  }
})

it('tests the lowest ordinary spending across retirement, using the same paths even with a legacy goal', () => {
  const params = plan({
    currentAge: 59,
    currentAssets: 2400,
    retirementAge: 60,
    endAge: 61,
    legacyTargetReal: 5000,
    simulationRuns: 5,
    lifestyleFloorMonthlyReal: 90,
  })
  const sampler = {
    nextGrowthFactor: (index: number, run: number) =>
      index === 0 ? [1, 0.75, 0.75, 0.65, 0][run] : 1,
    nextInflationFactor: () => 1,
  }
  const result = runMonteCarloSimulation(params, { sampler })
  expect(result.successRate).toBe(0)
  const details = result.shortfallDetails!
  const levels = details.lifestyle!.levels!
  expect(levels.find((row) => row.percent === 50)).toEqual({ percent: 50, cents: 5000, held: 3 })
  expect(levels.find((row) => row.percent === 100)).toEqual({ percent: 100, cents: 0, held: 5 })
  for (const { percent, cents, held } of levels) {
    const count = (amount: number) =>
      5 -
      (runMonteCarloSimulation({ ...params, lifestyleFloorMonthlyReal: amount / 100 }, { sampler })
        .shortfallDetails?.lifestyle?.affectedPaths ?? 0)
    expect(count(cents)).toBe(held)
    expect(count(cents + 1) * 100).toBeLessThan(percent * 5)
  }
  expect(
    runMonteCarloSimulation({ ...params, lifestyleFloorMonthlyReal: 0 }, { sampler })
      .shortfallDetails?.lifestyle
  ).toBeNull()
})
