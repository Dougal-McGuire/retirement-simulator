import { DEFAULT_PARAMS, type SimulationParams } from '@/types'
import {
  expectedLifecycleRealGrowthFactor,
  MAX_ANNUAL_COST_RATE,
  normalizeSimulationParams,
  runMonteCarloSimulation,
} from '../engine'
import { expectedRealReturn } from '../realReturn'

/** No spending, saving or tax: only growth and costs move the portfolio. */
const growthOnly: SimulationParams = {
  ...DEFAULT_PARAMS,
  currentAge: 40,
  retirementAge: 60,
  endAge: 60,
  currentAssets: 100_000,
  annualSavings: 0,
  cashFlows: [],
  customExpenses: [],
  oneTimeIncomes: [],
  monthlyPension: 0,
  averageROI: 0.06,
  roiVolatility: 0,
  simulationRuns: 5,
}

describe('annual costs', () => {
  it('come off the whole portfolio every year', () => {
    const { assetPercentiles, ages } = runMonteCarloSimulation({
      ...growthOnly,
      annualCostRate: 0.01,
    })
    // Balances are year-end figures: the first age has one year behind it.
    const at = ages.indexOf(59)
    expect(assetPercentiles.p50[at]).toBeCloseTo(100_000 * (1.06 * 0.99) ** (at + 1), 2)
  })

  it('also apply to recorded index returns, which know no costs', () => {
    const run = (annualCostRate: number) =>
      runMonteCarloSimulation({
        ...growthOnly,
        marketModel: 'historical' as const,
        annualCostRate,
      }).assetPercentiles.p50
    const free = run(0)
    const paid = run(0.01)
    expect(paid[10] / free[10]).toBeCloseTo(0.99 ** 11, 6)
  })

  it('change nothing at zero, and plans from before the field have none', () => {
    const { annualCostRate: _rate, ...older } = DEFAULT_PARAMS
    void _rate
    const before = runMonteCarloSimulation(older as SimulationParams)
    const after = runMonteCarloSimulation({ ...DEFAULT_PARAMS, annualCostRate: 0 })
    expect(before.assetPercentiles).toEqual(after.assetPercentiles)
    expect(before.successRate).toBe(after.successRate)
  })

  it('lower the success rate and the growth the lifecycle rule plans with', () => {
    const costly = { ...DEFAULT_PARAMS, annualCostRate: 0.015 }
    expect(runMonteCarloSimulation(costly).successRate).toBeLessThan(
      runMonteCarloSimulation(DEFAULT_PARAMS).successRate
    )
    expect(expectedLifecycleRealGrowthFactor(costly)).toBeLessThan(
      expectedLifecycleRealGrowthFactor(DEFAULT_PARAMS)
    )
    const history = { marketModel: 'historical' as const }
    expect(expectedLifecycleRealGrowthFactor({ ...costly, ...history })).toBeLessThan(
      expectedLifecycleRealGrowthFactor({ ...DEFAULT_PARAMS, ...history })
    )
  })

  it('refuse impossible rates', () => {
    const rate = (annualCostRate: number) =>
      normalizeSimulationParams({ ...DEFAULT_PARAMS, annualCostRate }).annualCostRate
    expect(rate(-0.01)).toBe(0)
    expect(rate(Number.NaN)).toBe(0)
    expect(rate(0.9)).toBe(MAX_ANNUAL_COST_RATE)
  })

  it('are part of the real return the inputs show', () => {
    expect(expectedRealReturn({ averageROI: 0.06, averageInflation: 0.02 })).toBeCloseTo(0.0392, 4)
    expect(
      expectedRealReturn({ averageROI: 0.06, averageInflation: 0.02, annualCostRate: 0.01 })
    ).toBeCloseTo(0.0288, 4)
  })
})
