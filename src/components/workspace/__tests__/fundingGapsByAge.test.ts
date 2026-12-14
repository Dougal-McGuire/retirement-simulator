import { DEFAULT_PARAMS } from '@/types'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { fundingGapsByAge, yearlyGaps } from '../fundingGapsByAge'

const ages = [60, 61, 62, 63, 64]

test('paths count once at their first gap regardless of later recovery or relapse', () => {
  const timeline = fundingGapsByAge(ages, [0, 0.02, 0.02, 0.12, 0.22], 100, 22)
  expect(timeline).toEqual({
    firstAge: 61,
    peakAge: 63,
    peakCount: 10,
    rows: [
      { age: 60, first: 0, byAge: 0 },
      { age: 61, first: 2, byAge: 2 },
      { age: 62, first: 0, byAge: 2 },
      { age: 63, first: 10, byAge: 12 },
      { age: 64, first: 10, byAge: 22 },
    ],
  })
})

test('starts with the first simulated year and recovers integer path counts before differencing', () => {
  const gaps = fundingGapsByAge([55, 56, 57], [0.29, 0.3, 1], 100, 100)
  expect(gaps?.firstAge).toBe(55)
  expect(gaps?.rows.map((row) => row.first)).toEqual([29, 1, 70])
  expect(gaps?.peakAge).toBe(57)
})

test('only displays complete, credible counts consistent with the affected paths', () => {
  for (const fractions of [
    undefined,
    [],
    [0],
    [0.1, 0.3, 0.2],
    [-0.1, 0, 0.2],
    [0, 0, 1.1],
    [0, Number.NaN, 0.2],
    [0, 0.123, 0.2],
    [0, 0.1, 0.3],
  ]) {
    expect(fundingGapsByAge([60, 61, 62], fractions, 10, 2)).toBeNull()
  }
  expect(fundingGapsByAge([60, 62], [0, 0.2], 10, 2)).toBeNull()
  expect(fundingGapsByAge([60, 61], [0, 0], 500, 0)).toBeNull()
  expect(fundingGapsByAge([60, 61], [0, 1], 0, 1)).toBeNull()
  expect(fundingGapsByAge([60, 61], [0, 1], 1.2, 1.2)).toBeNull()
})

test.each(['monteCarlo', 'historical'] as const)(
  'the %s distribution matches the model’s actual funding failures',
  (marketModel) => {
    const result = runMonteCarloSimulation({
      ...DEFAULT_PARAMS,
      marketModel,
      currentAssets: 120000,
      annualSavings: 0,
      withdrawalStrategy: 'fixedReal',
      simulationRuns: 500,
      legacyTargetReal: 1e7,
    })
    const { paths, funding } = result.shortfallDetails!
    expect(funding.affectedPaths).toBeGreaterThan(0)
    const gaps = fundingGapsByAge(result.ages, result.depletionByAge, paths, funding.affectedPaths)
    expect(gaps?.rows.reduce((total, row) => total + row.first, 0)).toBe(funding.affectedPaths)
    expect(gaps?.rows.at(-1)?.byAge).toBe(funding.affectedPaths)
    expect(gaps?.rows.map((row) => row.byAge / paths)).toEqual(result.depletionByAge)
  }
)
describe('all gaps in one year', () => {
  const first = fundingGapsByAge([60, 61, 62, 63, 64], [0, 0.2, 0.2, 0.3, 0.3], 10, 3)!
  const two = { affectedPaths: 2, meanMonthlyGapReal: 100, meanMonthlyGapNominal: 150 }
  const perYear = {
    61: two,
    63: { ...two, affectedPaths: 3 },
    64: { ...two, affectedPaths: 3 },
  }
  it('shows recovery, counts repeat misses and takes the earliest tied maximum', () => {
    const annual = yearlyGaps(first, perYear)!
    expect(annual.rows.map((row) => row.count)).toEqual([0, 2, 0, 3, 3])
    expect(annual.rows[2].gap).toBeNull()
    expect(annual.rows[1].gap).toMatchObject(two)
    expect(annual.peakAge).toBe(63)
    expect(annual.peakCount).toBe(3)
  })
  it('keeps the first-year chart when affected counts or amounts are incomplete', () => {
    expect(yearlyGaps(first, undefined)).toBeNull()
    expect(yearlyGaps(first, {})).toBeNull()
    for (const invalid of [
      { ...two, affectedPaths: 1 },
      { ...two, affectedPaths: 2.1 },
      { ...two, meanMonthlyGapReal: 0 },
      { ...two, meanMonthlyGapNominal: NaN },
    ]) {
      expect(yearlyGaps(first, { ...perYear, 61: invalid })).toBeNull()
    }
  })
})
