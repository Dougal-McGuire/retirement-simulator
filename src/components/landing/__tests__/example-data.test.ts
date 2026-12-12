import { buildDemoPlanParams } from '@/lib/plans/demoPlan'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { DEFAULT_PARAMS } from '@/types'
import { createLandingPreview } from '../preview-data'

it.each([
  ['base', DEFAULT_PARAMS],
  ['example', buildDemoPlanParams()],
] as const)(
  'derives the %s preview and its dashboard rate from exactly the same plan',
  (_, params) => {
    const preview = createLandingPreview(params, 80)
    const result = runMonteCarloSimulation({ ...params, simulationRuns: 80 })
    const dashboard = runMonteCarloSimulation(params)
    expect(preview.ages).toEqual(result.ages)
    expect(preview.retirementAge).toBe(params.retirementAge)
    expect(preview.currentAssets).toBe(params.currentAssets)
    expect(preview.annualSavings).toBe(params.annualSavings)
    expect(preview.legacyTargetReal).toBe(params.legacyTargetReal)
    expect(preview.rate).toBe(result.successRate)
    expect(preview.dashboardRate).toBe(dashboard.successRate)
    expect(preview.dashboardRuns).toBe(params.simulationRuns)
    for (const key of ['p10', 'p20', 'p50', 'p80', 'p90'] as const) {
      expect(preview.nominal[key]).toEqual(result.assetPercentiles[key].map(Math.round))
      expect(preview.real[key]).toEqual(result.assetPercentilesReal![key].map(Math.round))
    }
    expect(preview).not.toHaveProperty('params')
    expect(preview).not.toHaveProperty('cashFlowMeans')
  }
)
