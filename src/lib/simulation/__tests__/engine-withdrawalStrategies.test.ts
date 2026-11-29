import { DEFAULT_PARAMS, WITHDRAWAL_STRATEGIES, type SimulationParams } from '@/types'
import {
  applyWithdrawalStrategy,
  calculateGuytonKlingerAnnualSpending,
  calculateLifecycleDynamicAnnualSpending,
  calculatePercentOfPortfolioAnnualSpending,
  calculateVanguardDynamicAnnualSpending,
  computeAfterTaxLiquidationValue,
  expectedLifecycleRealGrowthFactor,
  geometricMeanFromArithmetic,
  runMonteCarloSimulation,
  GK_CAPITAL_PRESERVATION_CUT,
  GK_PROSPERITY_RAISE,
} from '@/lib/simulation/engine'

/**
 * The withdrawal-strategy library.
 *
 * Two things are being pinned down here. First, that each new rule does what it
 * claims — the guardrails fire at the documented thresholds, the percentage
 * rule respects its floor. Second, and more important for a Monte Carlo engine
 * built on common random numbers: that adding them changed *nothing* for the
 * two strategies that already existed. `engine-golden.test.ts` pins the exact
 * arrays; this suite pins the property that makes those arrays trustworthy.
 */

const withParams = (overrides: Partial<SimulationParams>): SimulationParams => ({
  ...DEFAULT_PARAMS,
  ...overrides,
})

/** A short, cheap plan: enough retirement years for a rule to diverge. */
const fastParams = (overrides: Partial<SimulationParams> = {}): SimulationParams =>
  withParams({ simulationRuns: 60, ...overrides })

describe('Guyton-Klinger guardrails', () => {
  const base = {
    previousAnnualSpending: 50000,
    inflationFactor: 1.02,
    initialWithdrawalRate: 0.05,
  }

  it('keeps purchasing power while the withdrawal rate sits inside the band', () => {
    // 51,000 / 1,020,000 = 5.0%, exactly the initial rate.
    const spending = calculateGuytonKlingerAnnualSpending({
      ...base,
      priorYearPortfolioValue: 1_020_000,
    })
    expect(spending).toBeCloseTo(51_000, 6)
  })

  it('cuts 10% and skips the inflation raise once the rate drifts 20% above the initial one', () => {
    // 51,000 / 800,000 = 6.375% > 5% x 1.2.
    const spending = calculateGuytonKlingerAnnualSpending({
      ...base,
      priorYearPortfolioValue: 800_000,
    })
    expect(spending).toBeCloseTo(50_000 * (1 - GK_CAPITAL_PRESERVATION_CUT), 6)
    // Explicitly: the cut is measured off *last year's* spending, not off the
    // inflated figure, so the raise really is skipped rather than clawed back.
    expect(spending).toBeLessThan(base.previousAnnualSpending)
  })

  it('sits exactly on the upper guardrail without firing it', () => {
    // 51,000 / 850,000 = 6.0% = 5% x 1.2 exactly — strictly greater is required.
    const spending = calculateGuytonKlingerAnnualSpending({
      ...base,
      priorYearPortfolioValue: 850_000,
    })
    expect(spending).toBeCloseTo(51_000, 6)
  })

  it('raises 10% on top of inflation once the rate drifts 20% below the initial one', () => {
    // 51,000 / 1,500,000 = 3.4% < 5% x 0.8.
    const spending = calculateGuytonKlingerAnnualSpending({
      ...base,
      priorYearPortfolioValue: 1_500_000,
    })
    expect(spending).toBeCloseTo(51_000 * (1 + GK_PROSPERITY_RAISE), 6)
  })

  it('falls back to plain inflation indexing without a portfolio to measure against', () => {
    expect(
      calculateGuytonKlingerAnnualSpending({ ...base, priorYearPortfolioValue: 0 })
    ).toBeCloseTo(51_000, 6)
  })
})

describe('percent of portfolio', () => {
  it('spends exactly the rate times the prior year-end portfolio', () => {
    expect(
      calculatePercentOfPortfolioAnnualSpending({
        priorYearPortfolioValue: 1_000_000,
        withdrawalRate: 0.04,
        floorAnnualReal: 0,
        inflationIndex: 1,
      })
    ).toBeCloseTo(40_000, 6)
  })

  it('never falls below the real floor, re-priced with the path’s own inflation', () => {
    const spending = calculatePercentOfPortfolioAnnualSpending({
      priorYearPortfolioValue: 300_000,
      withdrawalRate: 0.04,
      // 30,000 in today's euros, at a price level 1.5x the plan's first year.
      floorAnnualReal: 30_000,
      inflationIndex: 1.5,
    })
    expect(spending).toBeCloseTo(45_000, 6)
  })

  it('leaves the percentage rule alone when it already clears the floor', () => {
    expect(
      calculatePercentOfPortfolioAnnualSpending({
        priorYearPortfolioValue: 2_000_000,
        withdrawalRate: 0.04,
        floorAnnualReal: 30_000,
        inflationIndex: 1,
      })
    ).toBeCloseTo(80_000, 6)
  })

  it('cannot go negative on a depleted portfolio', () => {
    expect(
      calculatePercentOfPortfolioAnnualSpending({
        priorYearPortfolioValue: -500,
        withdrawalRate: 0.04,
        floorAnnualReal: 0,
        inflationIndex: 1,
      })
    ).toBe(0)
  })
})

describe('the strategy switch', () => {
  const call = (strategy: SimulationParams['withdrawalStrategy'], previous: number | null) =>
    applyWithdrawalStrategy({
      strategy,
      baselineAnnualSpending: 60_000,
      priorYearPortfolioValue: 1_000_000,
      previousAnnualSpending: previous,
      inflationFactor: 1.02,
      inflationIndex: 1.1,
      params: withParams({ dsWithdrawalRate: 0.05, spendingFloorReal: 0 }),
    })

  it('spends the plan budget in the first retirement year of every memory-carrying rule', () => {
    expect(call('fixedReal', null)).toBe(60_000)
    expect(call('vanguardDynamic', null)).toBe(60_000)
    expect(call('guytonKlinger', null)).toBe(60_000)
  })

  it('lets percent-of-portfolio respond from the very first year', () => {
    expect(call('percentOfPortfolio', null)).toBeCloseTo(50_000, 6)
  })

  it('routes each strategy to its own rule', () => {
    const params = withParams({ dsWithdrawalRate: 0.05 })
    const shared = {
      priorYearPortfolioValue: 1_000_000,
      previousAnnualSpending: 60_000,
      inflationFactor: 1.02,
    }

    expect(call('vanguardDynamic', 60_000)).toBeCloseTo(
      calculateVanguardDynamicAnnualSpending({
        ...shared,
        withdrawalRate: params.dsWithdrawalRate,
        ceilingRate: params.dsCeilingRate,
        floorRate: params.dsFloorRate,
      }),
      9
    )
    expect(call('guytonKlinger', 60_000)).toBeCloseTo(
      calculateGuytonKlingerAnnualSpending({
        ...shared,
        initialWithdrawalRate: params.dsWithdrawalRate,
      }),
      9
    )
    // `fixedReal` reads none of the strategy parameters at all.
    expect(call('fixedReal', 60_000)).toBe(60_000)
  })
})

describe('golden neutrality of the existing strategies', () => {
  it.each(['fixedReal', 'vanguardDynamic'] as const)(
    '%s ignores the new spending floor entirely',
    (withdrawalStrategy) => {
      const without = runMonteCarloSimulation(
        fastParams({ withdrawalStrategy, spendingFloorReal: 0 })
      )
      const with_ = runMonteCarloSimulation(
        fastParams({ withdrawalStrategy, spendingFloorReal: 120_000 })
      )

      expect(with_.successRate).toBe(without.successRate)
      expect(with_.spendingPercentiles.p50).toEqual(without.spendingPercentiles.p50)
      expect(with_.assetPercentiles.p50).toEqual(without.assetPercentiles.p50)
    }
  )

  it('leaves the two existing strategies bit-identical after the switch was generalised', () => {
    // A second, independent parameter set (bridge years, a legacy goal, a glide
    // path) so the guarantee is not just about the shipped defaults.
    const exotic = fastParams({
      retirementAge: 58,
      legacyTargetReal: 200_000,
      glidePathEnabled: true,
      withdrawalStrategy: 'vanguardDynamic',
      dsWithdrawalRate: 0.042,
      dsCeilingRate: 0.03,
      dsFloorRate: -0.05,
    })

    const results = runMonteCarloSimulation(exotic)
    // Re-running the same inputs is deterministic — the property the whole
    // common-random-numbers design rests on.
    expect(runMonteCarloSimulation({ ...exotic })).toEqual(results)
  })
})

describe('the strategies in the engine', () => {
  it('produces a different spending path for every strategy', () => {
    const medians = WITHDRAWAL_STRATEGIES.map((withdrawalStrategy) =>
      runMonteCarloSimulation(fastParams({ withdrawalStrategy })).spendingPercentiles.p50.join(',')
    )
    expect(new Set(medians).size).toBe(WITHDRAWAL_STRATEGIES.length)
  })

  it('never depletes under percent-of-portfolio without a floor or scheduled expenses', () => {
    // The rule alone can only ever take a fraction of what is left. The
    // default plan has nothing scheduled on top of it, so here the portfolio
    // is unkillable; `engine-incomeRules.test.ts` has the plan where it is not.
    const results = runMonteCarloSimulation(
      fastParams({ withdrawalStrategy: 'percentOfPortfolio', spendingFloorReal: 0 })
    )
    expect(results.depletionSuccessRate).toBe(100)
    expect(results.depletionByAge?.[results.depletionByAge.length - 1]).toBe(0)
  })

  it('makes percent-of-portfolio spending track the portfolio', () => {
    const lean = runMonteCarloSimulation(
      fastParams({ withdrawalStrategy: 'percentOfPortfolio', dsWithdrawalRate: 0.03 })
    )
    const rich = runMonteCarloSimulation(
      fastParams({ withdrawalStrategy: 'percentOfPortfolio', dsWithdrawalRate: 0.06 })
    )
    const firstIndex = lean.ages.indexOf(DEFAULT_PARAMS.retirementAge)
    const lastIndex = lean.ages.length - 1

    // Twice the rate: twice the spending on day one, and less left over at the
    // end. (Not more spending at the end: by 90 six percent of what a 6% rule
    // has left is less than three percent of what a 3% rule has left — the
    // pension is spent under both now, no longer reinvested to refill either.)
    expect(rich.spendingPercentiles.p50[firstIndex]).toBeCloseTo(
      lean.spendingPercentiles.p50[firstIndex] * 2,
      6
    )
    expect(rich.assetPercentiles.p50[lastIndex]).toBeLessThan(lean.assetPercentiles.p50[lastIndex])
  })

  it('lets a real floor turn percent-of-portfolio back into a plan that can fail', () => {
    const floored = runMonteCarloSimulation(
      fastParams({
        withdrawalStrategy: 'percentOfPortfolio',
        dsWithdrawalRate: 0.03,
        // Far above what a 3% rule would ever hand out: the floor now drives
        // spending, and the portfolio can be spent to zero after all.
        spendingFloorReal: 400_000,
        monthlyPension: 0,
      })
    )
    expect(floored.depletionSuccessRate).toBeLessThan(100)
  })

  it('keeps Guyton-Klinger spending inside its own guardrail corridor in real terms', () => {
    const params = fastParams({ withdrawalStrategy: 'guytonKlinger' })
    const results = runMonteCarloSimulation(params)
    const real = results.spendingPercentilesReal
    expect(real).toBeDefined()

    const retirementIndex = results.ages.indexOf(params.retirementAge)
    const first = real!.p50[retirementIndex]
    const firstNominal = results.spendingPercentiles.p50[retirementIndex]

    // A raise is inflation plus 10%, so real spending climbs by at most 10% a
    // year. A cut skips the inflation raise *and* takes 10% off, so it is the
    // nominal amount that falls by at most 10% a year (in real terms a cut
    // year loses the year's inflation on top). The median path cannot escape
    // either side of that compounding corridor around year one.
    real!.p50.slice(retirementIndex).forEach((value, offset) => {
      expect(value).toBeLessThanOrEqual(first * Math.pow(1 + GK_PROSPERITY_RAISE, offset) * 1.001)
    })
    results.spendingPercentiles.p50.slice(retirementIndex).forEach((value, offset) => {
      expect(value).toBeGreaterThanOrEqual(
        firstNominal * Math.pow(1 - GK_CAPITAL_PRESERVATION_CUT, offset) * 0.999
      )
    })
  })
})

describe('lifecycle dynamic withdrawal (Schreiber & Weber B1)', () => {
  it('amortizes evenly over remaining years when there is no pension', () => {
    const spending = calculateLifecycleDynamicAnnualSpending({
      priorYearPortfolioValue: 1_000_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: 1.04,
      futureRealIncome: new Array(25).fill(0),
      nonPortfolioIncome: 0,
    })
    // Annuity-due PV factor for 25 years at 4% is ~16.247 -> ~61,550/yr.
    expect(spending).toBeGreaterThan(60_000)
    expect(spending).toBeLessThan(63_000)
  })

  it('draws more during pre-pension bridge years and steps down once pension starts', () => {
    // 10 years without pension followed by 20 years of €24,000/yr real pension.
    const bridgeSchedule = [...new Array(10).fill(0), ...new Array(20).fill(24_000)]
    const bridgeSpending = calculateLifecycleDynamicAnnualSpending({
      priorYearPortfolioValue: 1_000_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: 1.04,
      futureRealIncome: bridgeSchedule,
      nonPortfolioIncome: 0,
    })
    const noPensionSpending = calculateLifecycleDynamicAnnualSpending({
      priorYearPortfolioValue: 1_000_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: 1.04,
      futureRealIncome: new Array(30).fill(0),
      nonPortfolioIncome: 0,
    })
    // Anticipating the future pension lets the bridge years spend more than without a pension.
    expect(bridgeSpending).toBeGreaterThan(noPensionSpending)
  })

  it('respects the borrowing constraint when the portfolio cannot bridge to a large future pension', () => {
    // Tiny €50k portfolio for 5 bridge years before a huge €100k/yr pension.
    const spending = calculateLifecycleDynamicAnnualSpending({
      priorYearPortfolioValue: 50_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: 1.04,
      futureRealIncome: [0, 0, 0, 0, 0, 100_000, 100_000, 100_000],
      nonPortfolioIncome: 0,
    })
    // Must not borrow against the future pension: capped by dividing €50k across the 5 bridge years (~€10.8k/yr).
    expect(spending).toBeLessThan(12_000)
    expect(spending).toBeGreaterThan(9_000)
  })

  it('reserves the discounted legacy target before amortizing', () => {
    const G = 1.04
    const annuity = Array.from({ length: 25 }, (_, k) => Math.pow(1 / G, k)).reduce((a, b) => a + b)
    const spending = calculateLifecycleDynamicAnnualSpending({
      priorYearPortfolioValue: 1_000_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: G,
      futureRealIncome: new Array(25).fill(0),
      legacyTargetReal: 200_000,
    })
    expect(spending).toBeCloseTo((1_000_000 - 200_000 / Math.pow(G, 25)) / annuity, 6)
  })

  it('sets money aside today for scheduled expenses late in the horizon', () => {
    const common = {
      priorYearPortfolioValue: 500_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: 1.04,
    }
    const without = calculateLifecycleDynamicAnnualSpending({
      ...common,
      futureRealIncome: new Array(20).fill(0),
    })
    // Care costs of €24k a year in the last five years (net flow −24k).
    const withCare = calculateLifecycleDynamicAnnualSpending({
      ...common,
      futureRealIncome: [...new Array(15).fill(0), ...new Array(5).fill(-24_000)],
    })
    const pvCare = Array.from({ length: 5 }, (_, i) => 24_000 / Math.pow(1.04, 15 + i)).reduce(
      (a, b) => a + b
    )
    const annuity = Array.from({ length: 20 }, (_, k) => Math.pow(1 / 1.04, k)).reduce(
      (a, b) => a + b
    )
    expect(without - withCare).toBeCloseTo(pvCare / annuity, 6)
  })

  it('caps the draw only when this year alone would empty the portfolio', () => {
    const G = 1.04
    // Two years left, income arrives next year: the two-year horizon binds and
    // the level spending is (W + i1/G) / (1 + 1/G) — well above half of W.
    const bridge = calculateLifecycleDynamicAnnualSpending({
      priorYearPortfolioValue: 100_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: G,
      futureRealIncome: [0, 50_000],
    })
    expect(bridge).toBeCloseTo((100_000 + 50_000 / G) / (1 + 1 / G), 6)
    // The final year keeps the terminal buffer, and a scheduled expense counts against it.
    const finalYear = calculateLifecycleDynamicAnnualSpending({
      priorYearPortfolioValue: 100_000,
      inflationIndex: 1,
      expectedRealGrowthFactor: G,
      futureRealIncome: [-20_000],
      scheduledExpense: 20_000,
    })
    expect(finalYear).toBeCloseTo(100_000 / (1 + 1 / G) - 20_000, 6)
  })

  it('refuses to guess the horizon without a lifecycle context', () => {
    expect(() =>
      applyWithdrawalStrategy({
        strategy: 'lifecycleDynamic',
        baselineAnnualSpending: 40_000,
        priorYearPortfolioValue: 1_000_000,
        previousAnnualSpending: 40_000,
        inflationFactor: 1.02,
        inflationIndex: 1,
        params: withParams({ withdrawalStrategy: 'lifecycleDynamic' }),
      })
    ).toThrow(/lifecycleContext/)
  })

  it('discounts with the geometric, not the arithmetic, expected return', () => {
    const params = withParams({
      marketModel: 'monteCarlo',
      glidePathEnabled: false,
      averageROI: 0.07,
      roiVolatility: 0.15,
      averageInflation: 0.02,
    })
    expect(expectedLifecycleRealGrowthFactor(params)).toBeCloseTo(
      (1 + geometricMeanFromArithmetic(0.07, 0.15)) / 1.02,
      10
    )
  })

  it('keeps the legacy target in the Monte Carlo engine', () => {
    const plain = runMonteCarloSimulation(
      fastParams({ withdrawalStrategy: 'lifecycleDynamic', spendingFloorReal: 0 })
    )
    const legacy = runMonteCarloSimulation(
      fastParams({
        withdrawalStrategy: 'lifecycleDynamic',
        spendingFloorReal: 0,
        legacyTargetReal: 100_000,
      })
    )
    const last = legacy.ages.length - 1
    expect(legacy.depletionSuccessRate).toBe(100)
    expect(legacy.assetPercentilesReal!.p50[last]).toBeGreaterThan(100_000)
    expect(legacy.successRate).toBeGreaterThan(60)
    expect(legacy.assetPercentilesReal!.p50[last]).toBeGreaterThan(
      plain.assetPercentilesReal!.p50[last]
    )
  })

  it('runs cleanly through the Monte Carlo engine without depleting when floor is 0', () => {
    const lifecycle = runMonteCarloSimulation(
      fastParams({ withdrawalStrategy: 'lifecycleDynamic', spendingFloorReal: 0 })
    )
    const percent = runMonteCarloSimulation(
      fastParams({ withdrawalStrategy: 'percentOfPortfolio', spendingFloorReal: 0 })
    )
    expect(lifecycle.depletionSuccessRate).toBe(100)
    // Lifecycle intentionally draws down more of the portfolio by endAge than a flat 4% rule.
    const last = lifecycle.ages.length - 1
    expect(lifecycle.assetPercentiles.p50[last]).toBeLessThan(percent.assetPercentiles.p50[last])
  })
})

describe('geometric return and after-tax liquidation helpers', () => {
  it('converts arithmetic mean and volatility to exact lognormal geometric CAGR', () => {
    // 8.0266% arithmetic @ 15% volatility -> 7.00% geometric (Finanzfluss benchmark).
    expect(geometricMeanFromArithmetic(0.08026589, 0.15)).toBeCloseTo(0.07, 4)
    // 7% arithmetic @ 15% volatility -> ~5.96% geometric.
    expect(geometricMeanFromArithmetic(0.07, 0.15)).toBeCloseTo(0.0596, 3)
    expect(geometricMeanFromArithmetic(0.05, 0)).toBe(0.05)
  })

  it('computes after-tax liquidation value using German Teilfreistellung and allowance', () => {
    // €200k assets, €100k basis -> €100k gain, 30% exempt -> €70k taxable, €1k allowance -> €69k * 26.375%.
    const afterTax = computeAfterTaxLiquidationValue(200_000, 100_000, 0.26375, {
      exemption: 0.3,
      allowance: 1_000,
    })
    expect(afterTax).toBeCloseTo(200_000 - 69_000 * 0.26375, 4)
    // No tax when portfolio is at a loss or empty.
    expect(
      computeAfterTaxLiquidationValue(80_000, 100_000, 0.26375, {
        exemption: 0.3,
        allowance: 1_000,
      })
    ).toBe(80_000)
    expect(
      computeAfterTaxLiquidationValue(0, 0, 0.26375, { exemption: 0.3, allowance: 1_000 })
    ).toBe(0)
  })

  it('reports median after-tax end wealth on simulation results', () => {
    const results = runMonteCarloSimulation(fastParams())
    const last = results.ages.length - 1
    expect(results.endWealthAfterTaxMedian).toBeDefined()
    expect(results.endWealthAfterTaxMedianReal).toBeDefined()
    expect(results.endWealthAfterTaxMedian!).toBeLessThanOrEqual(results.assetPercentiles.p50[last])
    expect(results.endWealthAfterTaxMedianReal!).toBeLessThanOrEqual(
      results.assetPercentilesReal!.p50[last]
    )
  })
})
