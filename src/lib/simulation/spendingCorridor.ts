import type {
  AnnualCashFlow,
  SimulationParams,
  SimulationResults,
  WithdrawalStrategy,
} from '@/types'
import { saleProceeds, type SaleProceeds } from '@/lib/insights/saleProceeds'
import { GK_CAPITAL_PRESERVATION_CUT, GK_PROSPERITY_RAISE } from '@/lib/simulation/engine'
import { budgetAnnualAt, buildCashFlowSeries } from '@/lib/simulation/cashFlows'

/**
 * The spending corridor: what a withdrawal strategy *promises*, next to what
 * the simulation actually produced.
 *
 * The percentile band is sampled — it is the distribution of outcomes over
 * hundreds of market paths. The floor and ceiling paths are not: they are
 * derived analytically from the rule itself, so they answer a different and
 * much more useful question. "P10 spending at 80" is where the unlucky tenth of
 * futures landed; "the floor at 80" is the least the rule can *ever* pay out,
 * whatever the market does. One is a forecast, the other is a guarantee, and
 * the planner draws them together on purpose.
 *
 * Everything in this module is in **monthly** euros, matching
 * `SimulationResults.spendingPercentiles`, and the planned paths are quoted in
 * **today's** euros. Deflating them for the nominal view is the caller's job
 * (`plannedPathsAtDisplayUnit`), because only the results know the realised
 * price level.
 *
 * Both sides of the picture are *total* spending. The band is what was paid in
 * each year (baseline plus scheduled flows, less any shortfall); the planned
 * lines are the rule's bound on the baseline **plus that age's scheduled
 * expenses**, which the engine pays on top of the rule. Leaving them out made
 * the median sit above its own "ceiling" in every year with care costs.
 */

/** The one caveat the corridor cannot express on its own. */
export type CorridorGuaranteeCaveat = 'portfolioMustLast' | 'none'

export interface PlannedSpendingPaths {
  /**
   * Lowest monthly spending the plan asks for at each age, in today's euros:
   * the rule's lower bound on the baseline plus the scheduled expenses of that
   * age. `null` where the strategy defines no floor.
   */
  floor: Array<number | null>
  /** Highest monthly spending the plan asks for, same units. `null` if unbounded. */
  ceiling: Array<number | null>
  hasFloor: boolean
  hasCeiling: boolean
  /**
   * A floor is only money in the bank while there is a portfolio to pay it
   * from — every rule-based floor carries this caveat. `percentOfPortfolio`
   * without a floor carries none because it makes no promise at all.
   */
  caveat: CorridorGuaranteeCaveat
}

/**
 * The plan's own lifetime spending budget in today's euros per month, as it
 * stands in the first retirement year — the amount every memory-carrying rule
 * starts from.
 *
 * Read from the cash-flow series rather than `customExpenses`, so it is exactly
 * the number the engine puts into `baselineAnnualExpenseThisYear` — a windowed
 * or one-off flow is intentionally not part of it, in either place. For a plan
 * whose budget items are all inflation-linked without growth it is simply
 * their sum; an item with its own growth has grown until retirement, and a
 * fixed-euro item has lost purchasing power until then.
 */
export function baselineMonthlySpending(params: SimulationParams): number {
  const { budgetMonthly } = plannedBudget(params)
  const retirementOffset = Math.max(0, params.retirementAge - params.currentAge)
  return budgetMonthly[Math.min(retirementOffset, budgetMonthly.length - 1)] ?? 0
}

/**
 * The two parts of what a plan asks to spend, per year offset and in today's
 * euros per month: the lifetime budget the withdrawal rule governs, and the
 * scheduled expenses (windows, one-offs) the engine pays on top of it.
 *
 * A nominally fixed amount is worth less every year; it is deflated with the
 * plan's central inflation assumption — exact while `inflationVolatility` is
 * 0, the plan's own expectation otherwise.
 */
function plannedBudget(params: SimulationParams): {
  budgetMonthly: number[]
  scheduledMonthly: number[]
} {
  const flows = buildCashFlowSeries(
    params.cashFlows ?? [],
    params.currentAge,
    Math.max(params.currentAge, params.endAge)
  )
  const inflation = 1 + Math.max(-0.99, params.averageInflation)
  const today = (linked: number, fixed: number, offset: number) =>
    (linked + fixed / Math.pow(inflation, offset)) / 12
  return {
    budgetMonthly: flows.expenseLinked.map((_, offset) => {
      const budget = budgetAnnualAt(flows, offset)
      return today(budget.linked, budget.fixed, offset)
    }),
    scheduledMonthly: flows.expenseLinked.map((linked, offset) =>
      today(linked, flows.expenseFixed[offset], offset)
    ),
  }
}

/** Per-year real growth factors of a strategy's lower and upper bound. */
function corridorFactors(params: SimulationParams): {
  floor: number | null
  ceiling: number | null
} {
  switch (params.withdrawalStrategy) {
    case 'fixedReal':
      // The budget, held constant in purchasing power. Floor and ceiling are
      // the same line, which is exactly the point of the strategy.
      return { floor: 1, ceiling: 1 }
    case 'vanguardDynamic':
      // Each year's spending is clamped to ±(floor|ceiling) around last year's
      // inflation-adjusted level, so in real terms the bounds compound.
      return { floor: 1 + params.dsFloorRate, ceiling: 1 + params.dsCeilingRate }
    case 'guytonKlinger':
      // Asymmetric on purpose, and this is the one place the corridor is an
      // assumption rather than an identity.
      //
      // The prosperity rule adds 10% *on top of* the inflation raise, so in
      // real terms it is exactly ×1.10. The capital-preservation rule instead
      // cuts 10% off last year's **nominal** withdrawal and skips the raise, so
      // in real terms it is ×0.90/(1+π) — it depends on the inflation the path
      // actually realises. The corridor uses the plan's central inflation
      // assumption, which is exact when `inflationVolatility` is 0 and a very
      // close approximation otherwise. That is also the honest headline: a
      // Guyton-Klinger floor erodes, where a Vanguard floor does not.
      return {
        floor: (1 - GK_CAPITAL_PRESERVATION_CUT) / (1 + Math.max(-0.99, params.averageInflation)),
        ceiling: 1 + GK_PROSPERITY_RAISE,
      }
    case 'percentOfPortfolio':
    case 'lifecycleDynamic':
      // Unbounded above (a bull market has no ceiling) and bounded below only
      // by the explicit real floor, handled by the caller.
      return { floor: null, ceiling: null }
    default:
      return { floor: null, ceiling: null }
  }
}

/**
 * The floor and ceiling the active strategy defines, per age, in today's euros
 * per month. Pure: no sampling, no results needed.
 *
 * Ages before retirement carry `null` — a rule that has not started yet
 * promises nothing, and drawing a flat line through the accumulation years
 * would suggest otherwise.
 */
export function buildPlannedSpendingPaths(
  params: SimulationParams,
  ages: readonly number[]
): PlannedSpendingPaths {
  const retirementAge = Math.max(params.currentAge, params.retirementAge)
  const { budgetMonthly, scheduledMonthly } = plannedBudget(params)
  const firstYearBudget = budgetMonthly[retirementAge - params.currentAge] ?? 0
  const { floor: floorFactor, ceiling: ceilingFactor } = corridorFactors(params)
  // Fixed real spending has no memory: it pays each year's own budget, which
  // only differs from the first year's when an item grows or is a fixed euro
  // amount. The other rules carry last year forward from the first budget.
  const followsBudget = params.withdrawalStrategy === 'fixedReal'
  const explicitFloor =
    params.withdrawalStrategy === 'percentOfPortfolio' ||
    params.withdrawalStrategy === 'lifecycleDynamic'
      ? Math.max(0, params.spendingFloorReal) / 12
      : 0

  const floor: Array<number | null> = []
  const ceiling: Array<number | null> = []

  ages.forEach((age) => {
    if (age < retirementAge) {
      floor.push(null)
      ceiling.push(null)
      return
    }

    // Year 0 of retirement spends the budget under every memory-carrying rule,
    // so the corridor opens there and widens by one factor per year after it.
    const yearsIn = age - retirementAge
    const offset = age - params.currentAge
    // Scheduled expenses ride on top of the rule, in the band and here alike.
    const scheduled = scheduledMonthly[offset] ?? 0
    const baseline = followsBudget ? (budgetMonthly[offset] ?? firstYearBudget) : firstYearBudget

    if (explicitFloor > 0) floor.push(explicitFloor + scheduled)
    else if (floorFactor === null) floor.push(null)
    else floor.push(baseline * Math.pow(floorFactor, yearsIn) + scheduled)

    if (ceilingFactor === null) ceiling.push(null)
    else ceiling.push(baseline * Math.pow(ceilingFactor, yearsIn) + scheduled)
  })

  const hasFloor = floor.some((value) => value !== null && value > 0)
  const hasCeiling = ceiling.some((value) => value !== null && value > 0)

  return {
    floor,
    ceiling,
    hasFloor,
    hasCeiling,
    caveat: hasFloor ? 'portfolioMustLast' : 'none',
  }
}

/**
 * Re-prices the planned paths into the unit the charts are drawing in.
 *
 * In real mode they are already right. In nominal mode a floor quoted in
 * today's euros has to grow with the median realised price level, otherwise the
 * "guarantee" would sink through a nominal band it is supposed to sit under.
 */
export function plannedPathsAtDisplayUnit(
  paths: PlannedSpendingPaths,
  inflationIndexP50: readonly number[] | undefined,
  displayReal: boolean
): PlannedSpendingPaths {
  if (displayReal || !inflationIndexP50) return paths

  const scale = (values: Array<number | null>) =>
    values.map((value, index) => (value === null ? null : value * (inflationIndexP50[index] ?? 1)))

  return { ...paths, floor: scale(paths.floor), ceiling: scale(paths.ceiling) }
}

export interface SpendingCorridorPoint {
  age: number
  spending_p10: number
  spending_p50: number
  spending_p90: number
  spending_band_lower: number
  spending_band_height: number
  floor: number | null
  ceiling: number | null
  /**
   * Mean gross portfolio withdrawal ÷ mean opening portfolio at this age: what
   * the rule actually sold, including capital gains tax, relative to what was
   * there. A ratio of *means* (not a median rate), so it is the same number in
   * either euro unit. `null` without cash-flow means (results persisted by an
   * older build) or with an empty portfolio.
   */
  withdrawalRateMean: number | null
  /**
   * The rate the withdrawal rule itself worked with at this age: mean
   * portfolio-funded baseline spending ÷ mean portfolio the rule measured
   * (see `AnnualCashFlow.ruleWithdrawal`). Net of pensions and other income,
   * before capital gains tax and without scheduled expenses — so under
   * `percentOfPortfolio` it reads exactly the configured rate. `null` for
   * results booked before the engine recorded it, or with an empty portfolio.
   */
  ruleWithdrawalRate: number | null
  /**
   * Where the year's paid spending came from, monthly, in the chart's unit:
   * the part covered by pensions and other recurring income after their tax,
   * and the rest, which the portfolio paid. Both from the *mean* cash flow of
   * all paths — medians cannot be split into parts — so they add up to the
   * mean paid spending, not to the median line. `null` without cash-flow means.
   */
  fundedByIncome: number | null
  fundedByPortfolio: number | null
  /** Annual means from the ledger in the chart's unit. Zero is a valid sale. */
  sale: SaleProceeds | null
}

/**
 * Split one year's mean paid spending into what recurring income covered and
 * what the portfolio paid, as monthly amounts. One-off income is not part of
 * the income side: the engine pays it into the portfolio, so what it funds
 * later is portfolio money.
 */
export function spendingFunding(
  cashFlow:
    | Pick<
        AnnualCashFlow,
        | 'incomeGross'
        | 'incomeTax'
        | 'expenses'
        | 'shortfall'
        | 'oneOffIncomeGross'
        | 'oneOffIncomeTax'
      >
    | undefined
): { fundedByIncome: number; fundedByPortfolio: number } | null {
  // Without the one-off detail the income total cannot be split: an
  // inheritance would read as income that paid the year's spending.
  if (!cashFlow || cashFlow.oneOffIncomeGross === undefined) return null
  const paid = Math.max(0, cashFlow.expenses - cashFlow.shortfall)
  const oneOffNet = (cashFlow.oneOffIncomeGross ?? 0) - (cashFlow.oneOffIncomeTax ?? 0)
  const recurringNet = Math.max(0, cashFlow.incomeGross - cashFlow.incomeTax - oneOffNet)
  const fromIncome = Math.min(paid, recurringNet)
  if (![paid, fromIncome].every(Number.isFinite)) return null
  return { fundedByIncome: fromIncome / 12, fundedByPortfolio: (paid - fromIncome) / 12 }
}

/** Gross withdrawal ÷ opening assets of one year's mean cash flow, or null if undefined. */
export function meanWithdrawalRate(
  cashFlow: Pick<AnnualCashFlow, 'openingAssets' | 'portfolioWithdrawal'> | undefined
): number | null {
  if (!cashFlow || !(cashFlow.openingAssets > 0)) return null
  const rate = cashFlow.portfolioWithdrawal / cashFlow.openingAssets
  return Number.isFinite(rate) ? rate : null
}

/**
 * The withdrawal rule's own rate for one year's mean cash flow: what the rule
 * took out of the portfolio for the baseline budget ÷ the portfolio value it
 * measured. `null` when the row predates the two fields or the portfolio is
 * empty.
 */
export function ruleWithdrawalRate(
  cashFlow: Pick<AnnualCashFlow, 'ruleWithdrawal' | 'rulePortfolio'> | undefined
): number | null {
  if (!cashFlow) return null
  const { ruleWithdrawal, rulePortfolio } = cashFlow
  if (ruleWithdrawal === undefined || rulePortfolio === undefined || !(rulePortfolio > 0)) {
    return null
  }
  const rate = ruleWithdrawal / rulePortfolio
  return Number.isFinite(rate) ? rate : null
}

export interface StrategyOutcomeMetrics {
  successRate: number
  /**
   * First retirement year's median spending, monthly, in today's euros. The
   * number a user recognises as "what I get to spend".
   */
  firstYearMonthlySpending: number
  /** Sum of the median real spending path over the retirement years, annualised. */
  medianLifetimeSpending: number
  /**
   * The rule's promised minimum at `referenceAge`, monthly, today's euros.
   * `null` when the strategy promises nothing.
   */
  guaranteedFloor: number | null
  /**
   * P90 ÷ P10 of real spending at `referenceAge`. 1.0 = the strategy delivers
   * the same income in every future; 2.0 = the lucky decile spends twice what
   * the unlucky one does. The stability half of the stability↔success trade.
   */
  volatilityRatio: number | null
  /** The age both `guaranteedFloor` and `volatilityRatio` are measured at. */
  referenceAge: number
  /**
   * Average monthly real spending across retirement years at P10, P50 and P90
   * (the central 80% / 8-of-10 range). Makes dynamic-strategy income spread
   * immediately tangible alongside the ratio at `referenceAge`.
   */
  typicalRangeP10: number
  typicalMedianMonthly: number
  typicalRangeP90: number
}

/**
 * A single, stable age to compare strategies at.
 *
 * 80 is far enough into retirement for the rules to have visibly diverged and
 * early enough to be inside almost every plan's horizon; plans that end sooner
 * fall back to their last year.
 */
export function corridorReferenceAge(params: SimulationParams): number {
  const retirement = Math.max(params.currentAge, params.retirementAge)
  return Math.min(Math.max(retirement, 80), Math.max(retirement, params.endAge))
}

const realSpendingAt = (results: SimulationResults) =>
  results.spendingPercentilesReal ?? results.spendingPercentiles

/**
 * Everything the planner reports about one strategy, derived from one run.
 *
 * Deliberately reads the *real* spending series: comparing a nominal euro at 60
 * with a nominal euro at 90 is how a plan looks like it is spending more every
 * year while its purchasing power falls.
 *
 * That series is **funded** spending (requested minus shortfall), so the five
 * strategies are ranked on what each one actually paid out: a rule that asks
 * for a generous budget and then runs dry does not get credit for the asking.
 */
export function summarizeStrategyOutcome(
  params: SimulationParams,
  results: SimulationResults,
  paths = buildPlannedSpendingPaths(params, results.ages)
): StrategyOutcomeMetrics {
  const spending = realSpendingAt(results)
  const referenceAge = corridorReferenceAge(params)
  const retirementAge = Math.max(params.currentAge, params.retirementAge)

  const referenceIndex = results.ages.findIndex((age) => age >= referenceAge)
  const firstRetirementIndex = results.ages.findIndex((age) => age >= retirementAge)

  const firstYearMonthlySpending =
    firstRetirementIndex === -1 ? 0 : (spending.p50[firstRetirementIndex] ?? 0)

  const medianLifetimeSpending =
    firstRetirementIndex === -1
      ? 0
      : spending.p50.slice(firstRetirementIndex).reduce((total, monthly) => total + monthly * 12, 0)

  const guaranteedFloor = referenceIndex === -1 ? null : (paths.floor[referenceIndex] ?? null)

  const p10 = referenceIndex === -1 ? 0 : (spending.p10[referenceIndex] ?? 0)
  const p90 = referenceIndex === -1 ? 0 : (spending.p90[referenceIndex] ?? 0)
  const volatilityRatio = p10 > 0 ? p90 / p10 : null

  const avgSlice = (series: readonly number[]) => {
    if (firstRetirementIndex === -1) return 0
    const slice = series.slice(firstRetirementIndex)
    return slice.length > 0 ? slice.reduce((sum, value) => sum + value, 0) / slice.length : 0
  }

  return {
    successRate: results.successRate,
    firstYearMonthlySpending,
    medianLifetimeSpending,
    guaranteedFloor,
    volatilityRatio,
    referenceAge,
    typicalRangeP10: avgSlice(spending.p10),
    typicalMedianMonthly: avgSlice(spending.p50),
    typicalRangeP90: avgSlice(spending.p90),
  }
}

export interface BestStrategyValues {
  successRate: number | null
  medianLifetimeSpending: number | null
  guaranteedFloor: number | null
  volatilityRatio: number | null
}

/**
 * The winning value per column of the five-strategy comparison: the highest
 * success rate, lifetime spending and floor, and the *lowest* spread (a steadier
 * income is the better one). Missing and non-finite values never win; a column
 * nobody can win is `null`.
 */
export function bestStrategyValues(
  outcomes: readonly StrategyOutcomeMetrics[]
): BestStrategyValues | null {
  if (outcomes.length === 0) return null
  const finite = (values: Array<number | null>) =>
    values.filter((value): value is number => value !== null && Number.isFinite(value))
  const pick = (values: Array<number | null>, choose: (...v: number[]) => number) => {
    const usable = finite(values)
    return usable.length > 0 ? choose(...usable) : null
  }
  return {
    successRate: pick(
      outcomes.map((o) => o.successRate),
      Math.max
    ),
    medianLifetimeSpending: pick(
      outcomes.map((o) => o.medianLifetimeSpending),
      Math.max
    ),
    guaranteedFloor: pick(
      outcomes.map((o) =>
        o.guaranteedFloor !== null && o.guaranteedFloor > 0 ? o.guaranteedFloor : null
      ),
      Math.max
    ),
    volatilityRatio: pick(
      outcomes.map((o) => o.volatilityRatio),
      Math.min
    ),
  }
}

/** True when `value` is the column's winner (floating-point tolerant). */
export function isBestValue(value: number | null, best: number | null | undefined): boolean {
  return value !== null && best != null && Math.abs(value - best) < 1e-9
}

/**
 * The corridor chart's data: the retirement slice of the spending band with the
 * planned floor/ceiling laid over it, in whichever unit the dashboard shows.
 */
export function buildSpendingCorridor(
  params: SimulationParams,
  results: SimulationResults,
  displayReal: boolean
): { points: SpendingCorridorPoint[]; paths: PlannedSpendingPaths } {
  const canShowReal = Boolean(results.spendingPercentilesReal)
  const real = displayReal && canShowReal
  const spending = (real && results.spendingPercentilesReal) || results.spendingPercentiles

  const paths = plannedPathsAtDisplayUnit(
    buildPlannedSpendingPaths(params, results.ages),
    results.inflationIndexP50,
    real
  )

  const retirementAge = Math.max(params.currentAge, params.retirementAge)
  const points: SpendingCorridorPoint[] = []

  // The split must be in the same unit as the band: no real rows, no split.
  const meanFlows = real ? results.cashFlowMeansReal : results.cashFlowMeans

  results.ages.forEach((age, index) => {
    if (age < retirementAge) return
    const funding = spendingFunding(meanFlows?.[index])
    const p10 = spending.p10[index] ?? 0
    const p90 = spending.p90[index] ?? 0
    points.push({
      age,
      spending_p10: p10,
      spending_p50: spending.p50[index] ?? 0,
      spending_p90: p90,
      spending_band_lower: p10,
      spending_band_height: Math.max(0, p90 - p10),
      floor: paths.floor[index] ?? null,
      ceiling: paths.ceiling[index] ?? null,
      withdrawalRateMean: meanWithdrawalRate(results.cashFlowMeans?.[index]),
      ruleWithdrawalRate: ruleWithdrawalRate(results.cashFlowMeans?.[index]),
      fundedByIncome: funding?.fundedByIncome ?? null,
      fundedByPortfolio: funding?.fundedByPortfolio ?? null,
      sale: saleProceeds(meanFlows?.[index]),
    })
  })

  return { points, paths }
}

/** All five strategies, in picker order. */
export const PLANNER_STRATEGIES: readonly WithdrawalStrategy[] = [
  'fixedReal',
  'vanguardDynamic',
  'guytonKlinger',
  'percentOfPortfolio',
  'lifecycleDynamic',
]
