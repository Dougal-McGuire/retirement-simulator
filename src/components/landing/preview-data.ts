import { DEFAULT_PARAMS, type PercentileData, type SimulationParams } from '@/types'
import { buildDemoPlanParams } from '@/lib/plans/demoPlan'
import { runMonteCarloSimulation, UNFUNDED_SPENDING_TOLERANCE } from '@/lib/simulation/engine'

export const PREVIEW_RUNS = 5000

/** Only the five plotted curves go into the static page, in whole euros.
 * The engine, individual paths and full ledgers stay out of the preview. */
function curves(series: PercentileData) {
  return {
    p10: series.p10.map(Math.round),
    p20: series.p20.map(Math.round),
    p50: series.p50.map(Math.round),
    p80: series.p80.map(Math.round),
    p90: series.p90.map(Math.round),
  }
}

export function createLandingPreview(params: SimulationParams, runs = PREVIEW_RUNS) {
  const result = runMonteCarloSimulation({ ...params, simulationRuns: runs })
  if (!result.assetPercentilesReal) throw new Error('Missing real asset balances for preview')
  return {
    currentAge: params.currentAge,
    retirementAge: params.retirementAge,
    legalRetirementAge: params.legalRetirementAge,
    endAge: params.endAge,
    currentAssets: params.currentAssets,
    annualSavings: params.annualSavings,
    legacyTargetReal: params.legacyTargetReal,
    requiredFunding: 1 - UNFUNDED_SPENDING_TOLERANCE,
    runs,
    rate: result.successRate,
    dashboardRuns: params.simulationRuns,
    dashboardRate: runMonteCarloSimulation(params).successRate,
    ages: result.ages,
    nominal: curves(result.assetPercentiles),
    real: curves(result.assetPercentilesReal),
  }
}

export type LandingPreview = ReturnType<typeof createLandingPreview>
export type LandingExamples = Record<'default' | 'demo', LandingPreview>

// LandingPage is statically generated. These two fixed, public examples
// are identical across locales. No session or visitor inputs enter here.
let previews: LandingExamples | undefined
export function getLandingPreviews(): LandingExamples {
  return (previews ??= {
    default: createLandingPreview(DEFAULT_PARAMS),
    demo: createLandingPreview(buildDemoPlanParams()),
  })
}
