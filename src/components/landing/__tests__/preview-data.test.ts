import { DEFAULT_PARAMS } from '@/types'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { createLandingPreview, PREVIEW_RUNS } from '../preview-data'

// Compare the complete preview with the earlier terminal figures and an
// independent, smaller sample using the same seeded stream.
const PREVIEW_PLAN = createLandingPreview(DEFAULT_PARAMS)
const PREVIEW_AGES = PREVIEW_PLAN.ages
const PREVIEW_SERIES = PREVIEW_PLAN.nominal
const PREVIEW_SUCCESS_RATE = PREVIEW_PLAN.rate
const APP_DEFAULT_RUNS = PREVIEW_PLAN.dashboardRuns
const PREVIEW_DEFAULT_RUNS_SUCCESS_RATE = PREVIEW_PLAN.dashboardRate
const PREVIEW_TERMINAL = { p10: 27711, p50: 1124260, p90: 5163060 }
const GUARD_RUNS = 1000

describe('landing preview data', () => {
  const guard = runMonteCarloSimulation({ ...DEFAULT_PARAMS, simulationRuns: GUARD_RUNS })

  it('describes the plan the app actually ships', () => {
    expect(PREVIEW_PLAN.currentAge).toBe(DEFAULT_PARAMS.currentAge)
    expect(PREVIEW_PLAN.retirementAge).toBe(DEFAULT_PARAMS.retirementAge)
    expect(PREVIEW_PLAN.legalRetirementAge).toBe(DEFAULT_PARAMS.legalRetirementAge)
    expect(PREVIEW_PLAN.endAge).toBe(DEFAULT_PARAMS.endAge)
    expect(PREVIEW_PLAN.currentAssets).toBe(DEFAULT_PARAMS.currentAssets)
    expect(APP_DEFAULT_RUNS).toBe(DEFAULT_PARAMS.simulationRuns)
    expect(PREVIEW_AGES).toEqual(guard.ages)
  })

  it('quotes a success rate the engine still produces', () => {
    // 1.5pp covers the sampling spread between 1,000 and 5,000 runs; a real
    // regression in the defaults or the engine moves it much further.
    expect(Math.abs(PREVIEW_SUCCESS_RATE - guard.successRate)).toBeLessThan(1.5)
  })

  it('quotes the dashboard number a fresh default plan reports', () => {
    const dashboard = runMonteCarloSimulation({
      ...DEFAULT_PARAMS,
      simulationRuns: APP_DEFAULT_RUNS,
    })
    // This one is exact: same params, same run count, same seeded stream as a
    // visitor's first dashboard run.
    expect(PREVIEW_DEFAULT_RUNS_SUCCESS_RATE).toBeCloseTo(dashboard.successRate, 1)
  })

  it('charts percentile bands the engine still produces', () => {
    const keys = ['p10', 'p20', 'p50', 'p80', 'p90'] as const
    for (const key of keys) {
      expect(PREVIEW_SERIES[key]).toHaveLength(guard.ages.length)
      // Percentiles at 1,000 vs 5,000 runs differ by a few percent, not by an
      // order of magnitude. 20% catches "these numbers are from another plan".
      guard.assetPercentiles[key].forEach((expected, index) => {
        const baked = PREVIEW_SERIES[key][index]
        expect(Math.abs(baked - expected)).toBeLessThan(Math.max(expected * 0.2, 25000))
      })
    }
  })

  it('keeps the hero callouts equal to the terminal points of the charted bands', () => {
    const last = PREVIEW_AGES.length - 1
    expect(PREVIEW_TERMINAL.p10).toBe(PREVIEW_SERIES.p10[last])
    expect(PREVIEW_TERMINAL.p50).toBe(PREVIEW_SERIES.p50[last])
    expect(PREVIEW_TERMINAL.p90).toBe(PREVIEW_SERIES.p90[last])
  })

  it('bakes more paths than a visitor runs by default', () => {
    expect(PREVIEW_RUNS).toBeGreaterThan(APP_DEFAULT_RUNS)
  })
})
