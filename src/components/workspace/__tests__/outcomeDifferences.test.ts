import type { SimulationResults } from '@/types'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { DEFAULT_PARAMS } from '@/types'
import { formatCompactPointChange } from '@/lib/format/simulationRate'
import { outcomeDifferences } from '../outcomeDifferences'

const sample = runMonteCarloSimulation({ ...DEFAULT_PARAMS, simulationRuns: 3 })

function forecast(start: number, medians: number[], real = true): SimulationResults {
  const values = (factor: number) => ({
    ...sample.assetPercentiles,
    p50: medians.map((v) => v * factor),
    p10: medians.map((v) => (v * factor) / 2),
  })
  return {
    ...sample,
    params: { ...sample.params, currentAge: start, endAge: start + medians.length - 1 },
    ages: medians.map((_, i) => start + i),
    assetPercentiles: values(1),
    assetPercentilesReal: real ? values(0.8) : undefined,
  }
}

describe('the saved and draft results', () => {
  it('compares the two displayed balances at the same age and rounds before subtracting', () => {
    const saved = forecast(67, [4060, 3000.6, 2100.4])
    const draft = forecast(68, [3710, 2680.6, 1650, 740])
    expect(outcomeDifferences(saved, draft, false)).toMatchObject({
      real: false,
      age: 69,
      sameEnd: false,
      ends: { saved: 2100, draft: 740 },
      median: { saved: 2100, draft: 2681, change: 581 },
      p10: { saved: 1050, draft: 1340, change: 290 },
    })
    expect(outcomeDifferences(draft, saved, true)).toMatchObject({
      real: true,
      age: 69,
      sameEnd: false,
      ends: { saved: 592, draft: 1680 },
      median: { saved: 2144, draft: 1680, change: -464 },
      p10: { saved: 1072, draft: 840, change: -232 },
    })
  })
  it('falls back to nominal for both when a saved result lacks the selected series', () => {
    expect(
      outcomeDifferences(forecast(60, [2000, 1100], false), forecast(60, [2450, 1200]), true)
    ).toMatchObject({
      real: false,
      age: 61,
      sameEnd: true,
      median: { saved: 1100, draft: 1200, change: 100 },
    })
  })
  it('never subtracts balances from non-overlapping plans or confuses an empty balance with a missing year', () => {
    const earlier = forecast(61, [1000, 0])
    const later = forecast(63, [1000, 0])
    expect(outcomeDifferences(earlier, later, false)).toMatchObject({
      age: null,
      median: null,
      p10: null,
      ends: { saved: 0, draft: 0 },
      sameEnd: false,
    })
    expect(outcomeDifferences(earlier, forecast(62, [125, 50]), false)).toMatchObject({
      age: 62,
      median: { saved: 0, draft: 125, change: 125 },
    })
  })
})

describe('compact point differences', () => {
  it('reserves the fixed-width zero for a tie in an Impact list', () => {
    expect(formatCompactPointChange(-0, 'de', true)).toBe('±0,0')
    expect(formatCompactPointChange(-0.02, 'en', true)).toBe('−0.02')
  })
  it.each([
    [0, 'en', '±0'],
    [0.4, 'de', '+0,4'],
    [-0.2, 'en', '−0.2'],
    [0.02, 'de', '+0,02'],
    [-0.005, 'en', '−0.005'],
    [90.05 - 90, 'en', '+0.1'],
    [90 - 90.05, 'en', '−0.1'],
    [4, 'de', '+4,0'],
    [0.033333, 'en', '+0.03'],
    [0.00005, 'en', '↑<0.01'],
    [-0.00005, 'de', '↓<0,01'],
  ] as const)('shows a real direction for %s in %s', (delta, locale, expected) => {
    expect(formatCompactPointChange(delta, locale)).toBe(expected)
  })
})
