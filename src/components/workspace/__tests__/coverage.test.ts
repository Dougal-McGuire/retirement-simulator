import { DEFAULT_PARAMS } from '@/types'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { coverageByAge, coverageAt, sharedAge, spendingCoverage } from '../coverage'

const ages = [60, 61, 62, 63, 64]
const example = () => coverageByAge(ages, [0.02, 0.07, 0.1, 0.5, 0.55], 100, 55)!

test('counts only paths still fully covered through the selected year, even after a later recovery', () => {
  const series = example()
  expect(series.paths).toBe(100)
  expect(series.rows.map((row) => row.covered)).toEqual([98, 93, 90, 50, 45])
  expect(series.rows.map((row) => row.first)).toEqual([2, 5, 3, 40, 5])
  expect(series.firstAge).toBe(60)
  expect(series.tenth).toBe(62)
  expect(series.median).toBe(63)
  expect(coverageAt(series, 62)).toMatchObject({ age: 62, covered: 90, first: 3, rate: 90 })
})

test('zero gaps is a complete curve, including when a bequest target can still fail', () => {
  const series = coverageByAge(ages, [0, 0, 0, 0, 0], 125, 0)!
  expect(series.rows.map((row) => row.rate)).toEqual([100, 100, 100, 100, 100])
  expect(series.firstAge).toBeNull()
  expect(series.median).toBeNull()
  expect(series.tenth).toBeNull()
})

test('historical thresholds are the first age at which at least a tenth or half have had a gap', () => {
  const series = coverageByAge(ages, [0, 12 / 125, 13 / 125, 62 / 125, 63 / 125], 125, 63)!
  expect(series.tenth).toBe(62)
  expect(series.median).toBe(64)
  expect(series.rows.at(-1)?.rate).toBe(49.6)
})

test('the first year can cross both thresholds, and 0% still means zero funded paths', () => {
  const series = coverageByAge(ages, [1, 1, 1, 1, 1], 500, 500)!
  expect(series.tenth).toBe(60)
  expect(series.median).toBe(60)
  expect(coverageAt(series, 64)).toMatchObject({ age: 64, rate: 0, covered: 0, first: 0 })
})

test('a saved plan is compared only at a shared age, never by row number or by extrapolation', () => {
  const earlier = coverageByAge([57, 58, 59, 60, 61], [0, 0, 0.1, 0.3, 0.4], 10, 4)!
  const later = coverageByAge([68, 69, 70], [0, 0.1, 0.2], 10, 2)!
  const current = example()
  expect(coverageAt(earlier, 60)?.rate).toBe(70)
  expect(coverageAt(current, 60)?.rate).toBe(98)
  expect(coverageAt(earlier, 64)).toBeNull()
  expect(coverageAt(current, 59)).toBeNull()
  expect(sharedAge(current, earlier, 64)).toBe(61)
  expect(sharedAge(earlier, current, 59)).toBe(60)
  expect(sharedAge(current, earlier, 60)).toBe(60)
  expect(sharedAge(current, later, 63)).toBeNull()
})

test('missing, non-monotone, out-of-range and inconsistent counts never imply complete funding', () => {
  for (const series of [
    undefined,
    [],
    [0],
    [0, 0.1, 0.09, 0.2, 0.3],
    [0, -1, 0, 0, 0],
    [0, 0, 0, 0, 0.001],
    [0, 0, 0, 0, 1.1],
    [0, 0, 0, 0, NaN],
  ]) {
    expect(coverageByAge(ages, series, 100)).toBeNull()
  }
  expect(coverageByAge(ages, [0, 0, 0, 0, 0], 125, 2)).toBeNull()
  expect(coverageByAge([60, 62], [0, 0], 100)).toBeNull()
  expect(coverageByAge([60, 61], [0, 0], 0)).toBeNull()
  expect(coverageByAge(ages, [0, 0, 0, 0, 0.4], 125)?.rows.at(-1)?.covered).toBe(75)
})

test.each(['monteCarlo', 'historical'] as const)(
  'uses the %s funding series independently of the bequest',
  (marketModel) => {
    const result = runMonteCarloSimulation({
      ...DEFAULT_PARAMS,
      marketModel,
      simulationRuns: 500,
      currentAssets: 25000000,
      legacyTargetReal: 1e10,
    })
    const { paths, funding, bequestOnlyPaths } = result.shortfallDetails!
    const series = coverageByAge(result.ages, result.depletionByAge, paths, funding.affectedPaths)!
    expect(spendingCoverage(result)).toEqual(series)
    expect(
      spendingCoverage({
        ...result,
        params: { ...result.params, endAge: result.params.endAge + 1 },
      })
    ).toBeNull()
    expect(
      spendingCoverage({
        ...result,
        params: { ...result.params, currentAge: result.params.currentAge - 1 },
      })
    ).toBeNull()
    expect(spendingCoverage({ ...result, depletionByAge: undefined })).toBeNull()
    expect(spendingCoverage({ ...result, shortfallDetails: undefined })).toEqual(series)
    expect(bequestOnlyPaths).toBeGreaterThan(0)
    expect(series.rows.at(-1)?.covered).toBe(paths - funding.affectedPaths)
    expect(series.rows.at(-1)!.rate).toBeGreaterThan(result.successRate)
  }
)
