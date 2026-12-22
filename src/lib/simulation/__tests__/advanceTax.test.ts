import { DEFAULT_PARAMS, type SimulationParams } from '@/types'
import { advanceAmount, advanceTaxToday, MAX_ADVANCE_TAX_BASE_RATE } from '../advanceTax'
import { applyCashFlows } from '../cashFlows'
import {
  hashSimulationParams,
  normalizeSimulationParams,
  runMonteCarloSimulation,
  type MarketSampler,
} from '../engine'

const TAX = 0.26375

/** 100,000 € that only grows: no saving, no spending, prices stand still. */
const quiet: SimulationParams = {
  ...DEFAULT_PARAMS,
  currentAge: 50,
  retirementAge: 53,
  endAge: 53,
  currentAssets: 100_000,
  initialUnrealizedGain: 0,
  annualSavings: 0,
  cashFlows: [],
  customExpenses: [],
  oneTimeIncomes: [],
  monthlyPension: 0,
  averageInflation: 0,
  inflationVolatility: 0,
  equityFundExemption: 0.3,
  taxAllowanceAnnual: 0,
  simulationRuns: 2,
  advanceTaxBaseRate: 0.032,
}

const market = (...factors: number[]): MarketSampler => ({
  nextGrowthFactor: (year) => factors[year] ?? 1,
  nextInflationFactor: () => 1,
})

const ledger = (params: SimulationParams, ...factors: number[]) =>
  runMonteCarloSimulation(params, { sampler: market(...factors) }).cashFlowMeans ?? []

describe('advanceAmount', () => {
  it('is 70 % of the base rate, at most the gain and never below zero', () => {
    expect(advanceAmount(100_000, 10_000, 0.032)).toBeCloseTo(2_240, 8)
    expect(advanceAmount(100_000, 1_500, 0.032)).toBe(1_500)
    expect(advanceAmount(100_000, -5_000, 0.032)).toBe(0)
    expect(advanceAmount(100_000, 10_000, -0.0045)).toBe(0)
  })

  it('counts only units still held at the end of the year', () => {
    expect(advanceAmount(100_000, 10_000, 0.032, 0.75)).toBeCloseTo(1_680, 8)
  })

  it('states what a good year costs on today’s portfolio', () => {
    const today = advanceTaxToday(
      { ...quiet, currentAssets: 500_000, capitalGainsTax: 26.375 },
      1000
    )
    expect(today.amount).toBeCloseTo(11_200, 6)
    expect(today.tax).toBeCloseTo((11_200 * 0.7 - 1_000) * TAX, 6)
  })
})

describe('Vorabpauschale in the engine', () => {
  it('is paid the January after a gain, and not after a loss', () => {
    const rows = ledger(quiet, 1.1, 0.9, 1.05)
    expect(rows[0].advanceTax).toBe(0)
    expect(rows[1].advanceTax).toBeCloseTo(2_240 * 0.7 * TAX, 6)
    expect(rows[2].advanceTax).toBe(0)
    expect(rows[3].advanceTax).toBeGreaterThan(0)
  })

  it('uses the allowance of the year it is received in', () => {
    // 2,240 × 70 % = 1,568 taxable: 1,000 € of it is sheltered.
    const rows = ledger({ ...quiet, taxAllowanceAnnual: 1_000 }, 1.1)
    expect(rows[1].advanceTax).toBeCloseTo(568 * TAX, 6)
    expect(ledger({ ...quiet, taxAllowanceAnnual: 2_000 }, 1.1)[1].advanceTax).toBe(0)
  })

  it('is credited on sale: with no allowance the total tax is the same without growth in between', () => {
    const settle = (rate: number) => {
      const params = { ...quiet, advanceTaxBaseRate: rate }
      return runMonteCarloSimulation(params, { sampler: market(1.1) }).endWealthAfterTaxMedian ?? 0
    }
    // Sold at the end of a flat market, the early payment changes nothing.
    expect(settle(0.032)).toBeCloseTo(settle(0), 4)
  })

  it('lets an allowance that would lapse shelter part of the gain for good', () => {
    const params = { ...quiet, taxAllowanceAnnual: 2_000 }
    const after = (rate: number) =>
      runMonteCarloSimulation(
        { ...params, advanceTaxBaseRate: rate },
        { sampler: market(1.05, 1.05, 1.05) }
      ).endWealthAfterTaxMedian ?? 0
    expect(after(0.032)).toBeGreaterThan(after(0) + 500)
  })

  it('keeps every year of the ledger in balance', () => {
    const params = { ...DEFAULT_PARAMS, advanceTaxBaseRate: 0.032, simulationRuns: 40 }
    for (const rows of [
      runMonteCarloSimulation(params).cashFlowMeans ?? [],
      runMonteCarloSimulation(params).cashFlowMeansReal ?? [],
    ]) {
      expect(rows.length).toBeGreaterThan(20)
      for (const row of rows) {
        expect(row.incomeGross + row.savings + row.portfolioWithdrawal + row.shortfall).toBeCloseTo(
          row.incomeTax + row.capitalGainsTax + row.expenses + row.portfolioContribution,
          4
        )
        expect(
          row.openingAssets +
            row.investmentReturn +
            row.portfolioContribution -
            row.portfolioWithdrawal
        ).toBeCloseTo(row.closingAssets, 4)
        expect(row.advanceTax ?? 0).toBeLessThanOrEqual(row.capitalGainsTax + 1e-9)
        expect(row.capitalGainsTax).toBeLessThanOrEqual(row.portfolioWithdrawal + 1e-9)
      }
    }
  })

  it('ends with the portfolio', () => {
    const params = applyCashFlows({
      ...quiet,
      retirementAge: 50,
      withdrawalStrategy: 'fixedReal',
      cashFlows: [
        { id: 'rent', name: 'Rent', kind: 'expense', amount: 70_000, frequency: 'annual' },
      ],
    })
    const rows = ledger(params, 1.1, 1.1, 1.1)
    expect(rows[1].closingAssets).toBe(0)
    expect(rows[2].advanceTax).toBe(0)
  })

  it('changes nothing while it is off, and plans from before the field have none', () => {
    const { advanceTaxBaseRate: _rate, ...older } = DEFAULT_PARAMS
    void _rate
    const before = runMonteCarloSimulation(older as SimulationParams)
    const after = runMonteCarloSimulation(DEFAULT_PARAMS)
    expect(after.cashFlowMeans).toEqual(before.cashFlowMeans)
    expect(after.cashFlowMeans?.[0]).not.toHaveProperty('advanceTax')
    expect(hashSimulationParams(DEFAULT_PARAMS)).toBe(
      hashSimulationParams(older as SimulationParams)
    )
    expect(
      normalizeSimulationParams({ ...DEFAULT_PARAMS, advanceTaxBaseRate: 5 }).advanceTaxBaseRate
    ).toBe(MAX_ADVANCE_TAX_BASE_RATE)
  })
})
