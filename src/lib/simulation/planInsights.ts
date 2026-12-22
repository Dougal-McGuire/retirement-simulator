import { expectedRealReturn } from '@/lib/simulation/realReturn'
import { retirementSliderRange } from '@/lib/validation/fieldValidation'
import type { CashFlow, CustomExpense, SimulationParams, SimulationResults } from '@/types'
import {
  applyCashFlows,
  cashFlowsEqual,
  isCashFlowEnabled,
  netPensionAnnualAtAge,
} from '@/lib/simulation/cashFlows'
import {
  calculateCombinedExpenses,
  taxContext,
  normalizeSimulationParams,
} from '@/lib/simulation/engine'
import { planTiming } from '@/lib/insights/planTiming'
import { firstYearWithdrawalRate as ledgerWithdrawalRate } from '@/lib/insights/ledger'

export type PlanHealth = 'strong' | 'watch' | 'strained'

export type PlanInsightMetrics = {
  health: PlanHealth
  annualSpending: number
  monthlySpending: number
  pensionAnnual: number
  /** Same pension after the Besteuerungsanteil × income-tax rate haircut. */
  pensionAnnualNet: number
  bridgeYears: number
  /** The main pension ends the bridge. A smaller pension can start earlier. */
  mainPensionAge: number | null
  retirementMedianAssets: number
  horizonMedianAssets: number
  firstYearPortfolioNeed: number
  firstYearWithdrawalRate: number | null
  realReturn: number
}

const comparableNumericParamKeys = [
  'currentAge',
  'retirementAge',
  'legalRetirementAge',
  'endAge',
  'currentAssets',
  'initialUnrealizedGain',
  'annualSavings',
  'annualSavingsGrowthRate',
  'monthlyPension',
  'averageROI',
  'roiVolatility',
  'averageInflation',
  'inflationVolatility',
  'annualCostRate',
  'capitalGainsTax',
  'taxAllowanceAnnual',
  'equityFundExemption',
  'advanceTaxBaseRate',
  'pensionTaxablePortion',
  'pensionTaxRate',
  'legacyTargetReal',
  'equityAllocationStart',
  'equityAllocationEnd',
  'bondReturn',
  'bondVolatility',
  'dsWithdrawalRate',
  'dsCeilingRate',
  'dsFloorRate',
  'spendingFloorReal',
  'lifestyleFloorMonthlyReal',
  'simulationRuns',
] as const satisfies readonly (keyof SimulationParams)[]

export const DEFAULT_SPENDING_CUT = 10

// Whole-euro entries retain the established rounding. Keep cents on
// imported bills so reducing €1.90 cannot increase it to €2.
function reducedAmount(value: number, percent: number) {
  if (!Number.isInteger(percent) || percent <= 0 || percent > 100) return value
  const units = Number.isInteger(value) ? 1 : 100
  const candidate = Math.round((Math.round(value * units) * (100 - percent)) / 100) / units
  return Math.max(0, Math.min(value, candidate))
}

const scaleExpenses = (expenses: CustomExpense[], percent: number) =>
  expenses.map((expense) => ({
    ...expense,
    amount: reducedAmount(expense.amount, percent),
  }))

/**
 * "Spend 10% less" means every recurring expense, not only the ones the legacy
 * array can express — a windowed care-cost flow is spending too. One-off
 * expenses are left alone: a roof repair does not get 10% cheaper by choosing
 * to live more modestly. Switched-off flows are left alone too: the lever is
 * measured on what the plan counts, and applying it must change only that.
 */
function lowerExpenseBy(flow: CashFlow, percent: number): CashFlow {
  return flow.kind === 'expense' && flow.frequency !== 'once' && isCashFlowEnabled(flow)
    ? { ...flow, amount: reducedAmount(flow.amount, percent) }
    : flow
}

export function lowerRecurringExpense(flow: CashFlow): CashFlow {
  return lowerExpenseBy(flow, DEFAULT_SPENDING_CUT)
}

/**
 * Normalised parameter sets by object identity. The store hands out a new
 * `params` object per edit and `results.params` lives as long as its results,
 * so a selector that runs on every store update normalises each at most once.
 */
const normalizedByIdentity = new WeakMap<SimulationParams, SimulationParams>()

function normalizedParams(params: SimulationParams): SimulationParams {
  let normalized = normalizedByIdentity.get(params)
  if (!normalized) {
    normalized = normalizeSimulationParams(params)
    normalizedByIdentity.set(params, normalized)
  }
  return normalized
}

/**
 * True when both parameter sets describe the same simulation — i.e. results
 * computed for one are the results of the other.
 *
 * Both sides are compared **as the engine reads them** (normalised). The
 * second argument is usually `results.params`, which is the engine's
 * normalised copy of what it was asked to run; comparing it with the raw
 * request made every plan the engine had to repair look permanently stale
 * (a retirement age below the current age, a run count above the cap, an
 * out-of-range rate). Normalising the request the same way asks the question
 * that matters: would a re-run produce anything else?
 */
export function areSimulationParamsEqual(
  currentInput: SimulationParams,
  resultInput: SimulationParams
): boolean {
  const currentParams = normalizedParams(currentInput)
  const resultParams = normalizedParams(resultInput)

  if (currentParams.withdrawalStrategy !== resultParams.withdrawalStrategy) {
    return false
  }

  if (
    currentParams.oneOffIncomeTiming !== resultParams.oneOffIncomeTiming ||
    currentParams.marketModel !== resultParams.marketModel ||
    currentParams.glidePathEnabled !== resultParams.glidePathEnabled ||
    currentParams.householdType !== resultParams.householdType
  ) {
    return false
  }

  if (comparableNumericParamKeys.some((key) => currentParams[key] !== resultParams[key])) {
    return false
  }

  if (currentParams.oneTimeIncomes.length !== resultParams.oneTimeIncomes.length) {
    return false
  }

  if (
    currentParams.oneTimeIncomes.some((income, index) => {
      const resultIncome = resultParams.oneTimeIncomes[index]
      return (
        income.age !== resultIncome.age ||
        income.amount !== resultIncome.amount ||
        income.name !== resultIncome.name
      )
    })
  ) {
    return false
  }

  // Windowed / one-off / nominally fixed flows have no counterpart in the two
  // legacy arrays, so results computed before one was added must go stale too.
  if (!cashFlowsEqual(currentParams.cashFlows ?? [], resultParams.cashFlows ?? [])) {
    return false
  }

  if (currentParams.customExpenses.length !== resultParams.customExpenses.length) {
    return false
  }

  return !currentParams.customExpenses.some((expense, index) => {
    const resultExpense = resultParams.customExpenses[index]
    return (
      expense.id !== resultExpense.id ||
      expense.name !== resultExpense.name ||
      expense.amount !== resultExpense.amount ||
      expense.interval !== resultExpense.interval
    )
  })
}

export function getPlanHealth(successRate: number): PlanHealth {
  if (successRate >= 90) return 'strong'
  if (successRate >= 75) return 'watch'
  return 'strained'
}

/** Both sides of the tax preview use the same payment year, including
 * growth on any smaller pension that started before the main one. */
export function pensionYearAmounts(params: SimulationParams, age: number) {
  const context = taxContext(params)
  return {
    gross: netPensionAnnualAtAge(params.cashFlows, age, { ...context, pensionTaxRate: 0 }),
    net: netPensionAnnualAtAge(params.cashFlows, age, context),
  }
}

export function buildPlanInsightMetrics(
  params: SimulationParams,
  results: SimulationResults | null,
  options: { displayReal?: boolean } = {}
): PlanInsightMetrics {
  // Display-only: picks which pre-computed asset series the euro figures read
  // from. Ratios (withdrawal rate, real return) and base-year amounts such as
  // the expense total are already unit-free or already in today's euros.
  const assetPercentiles =
    (options.displayReal ? results?.assetPercentilesReal : undefined) ?? results?.assetPercentiles
  const combinedExpenses = calculateCombinedExpenses(params.customExpenses)
  const pensionContext = {
    currentAge: params.currentAge,
    legalRetirementAge: params.legalRetirementAge,
    pensionTaxablePortion: params.pensionTaxablePortion,
    pensionTaxRate: params.pensionTaxRate,
  }
  const { pension, bridge } = planTiming(params)
  const amounts = pension ? pensionYearAmounts(params, pension.age) : null
  const retirementIndex = results
    ? Math.max(
        0,
        results.ages.findIndex((age) => age >= params.retirementAge)
      )
    : -1
  const safeRetirementIndex = retirementIndex === -1 ? 0 : retirementIndex
  const horizonIndex = results ? Math.max(0, results.ages.length - 1) : 0
  const retirementMedianAssets = assetPercentiles?.p50[safeRetirementIndex] ?? params.currentAssets
  const horizonMedianAssets = assetPercentiles?.p50[horizonIndex] ?? params.currentAssets
  // Whatever pays out in the first retirement year — a company pension that
  // starts before the statutory one counts, the statutory one alone does not.
  const firstYearPension = netPensionAnnualAtAge(
    params.cashFlows ?? [],
    params.retirementAge,
    pensionContext
  )
  const firstYearPortfolioNeed = Math.max(0, combinedExpenses.combinedAnnual - firstYearPension)
  // The one definition the report and the plan score use: what the engine
  // booked, not a rate re-derived from the budget and the median portfolio.
  const firstYearWithdrawalRate = results ? ledgerWithdrawalRate(params, results) : null
  const realReturn = expectedRealReturn(params)

  return {
    health: getPlanHealth(results?.successRate ?? 0),
    annualSpending: combinedExpenses.combinedAnnual,
    monthlySpending: combinedExpenses.combinedMonthly,
    pensionAnnual: amounts?.gross ?? 0,
    pensionAnnualNet: amounts?.net ?? 0,
    bridgeYears: bridge?.years ?? 0,
    mainPensionAge: pension?.age ?? null,
    retirementMedianAssets,
    horizonMedianAssets,
    firstYearPortfolioNeed,
    firstYearWithdrawalRate,
    realReturn,
  }
}

/**
 * Stress levers run at the plan's own run count — the same `effectiveRuns` the
 * dashboard hero was measured at.
 *
 * They used to run at `clamp(runs / 2, 150, 500)` for responsiveness, with a
 * separately re-measured baseline to keep the deltas honest. That made the
 * panel quote a baseline of its own (94.4 %) underneath a hero reading 95.2 %,
 * which is indefensible however carefully the delta was computed: two numbers
 * describing one plan must be one number. Common random numbers make the
 * lever runs a strict re-use of the hero's scenario set, so the baseline is now
 * literally the hero's result — no second run, and nothing left to disagree.
 */
export function scenarioPreviewRuns(params: SimulationParams): number {
  return params.simulationRuns
}

/**
 * The unchanged plan at the levers' run count. Identical to `params` now that
 * the levers no longer reduce the count; kept as the single place that would
 * have to change if they ever do again.
 */
export function buildScenarioBaselineParams(params: SimulationParams): SimulationParams {
  return { ...params, simulationRuns: scenarioPreviewRuns(params) }
}

export interface ScenarioOptions {
  /** A whole percentage of the selected recurring expenses. */
  spendingCut?: number
  annualSavings?: number
  retirementAge?: number
  /** These bills stay at their current amounts for this trial only. */
  keepExpenses?: readonly string[]
}

function spendingScenario(params: SimulationParams, options: ScenarioOptions) {
  const percent = options.spendingCut ?? DEFAULT_SPENDING_CUT
  const reduce = (flow: CashFlow) => lowerExpenseBy(flow, percent)
  const kept = new Set(options.keepExpenses)
  if (!kept.size)
    return {
      customExpenses: scaleExpenses(params.customExpenses, percent),
      cashFlows: (params.cashFlows ?? []).map(reduce),
    }
  // A limited period may not have a corresponding legacy expense.
  // Restore each selected amount by id, then project the monthly budget.
  const cashFlows = params.cashFlows.map((flow) => (kept.has(flow.id) ? flow : reduce(flow)))
  const projected = applyCashFlows({ ...params, cashFlows })
  return { cashFlows: projected.cashFlows, customExpenses: projected.customExpenses }
}

export function buildScenarioParams(params: SimulationParams, options: ScenarioOptions = {}) {
  const previewRuns = scenarioPreviewRuns(params)
  const { min, max } = retirementSliderRange(params).entryBounds
  const proposed = options.retirementAge
  const retirementAge =
    proposed === undefined
      ? Math.min(100, Math.max(params.currentAge, params.endAge - 1), params.retirementAge + 2)
      : Number.isInteger(proposed) && proposed >= min && proposed <= max
        ? proposed
        : params.retirementAge

  const annualSavings =
    options.annualSavings === undefined
      ? Math.round(params.annualSavings * 1.1)
      : Number.isSafeInteger(options.annualSavings) && options.annualSavings >= 0
        ? options.annualSavings
        : params.annualSavings

  return [
    {
      id: 'laterRetirement',
      params: {
        ...params,
        retirementAge,
        simulationRuns: previewRuns,
      },
    },
    {
      id: 'moreSavings',
      params: {
        ...params,
        annualSavings,
        simulationRuns: previewRuns,
      },
    },
    {
      id: 'lowerSpending',
      params: {
        ...params,
        ...spendingScenario(params, options),
        simulationRuns: previewRuns,
      },
    },
  ] as const
}

/** The stress levers `buildScenarioParams` builds, by id. */
export type ScenarioId = ReturnType<typeof buildScenarioParams>[number]['id']

/**
 * The parameters each stress lever changes — exactly what "Übernehmen" writes
 * into the draft, and exactly what its undo puts back. Spending is both legacy
 * expenses and the flow list: the store folds one into the other, so applying
 * only one of them would let the other win.
 */
export const SCENARIO_APPLY_KEYS = {
  laterRetirement: ['retirementAge'],
  moreSavings: ['annualSavings'],
  lowerSpending: ['customExpenses', 'cashFlows'],
} as const satisfies Record<ScenarioId, readonly (keyof SimulationParams)[]>

export function isScenarioId(value: unknown): value is ScenarioId {
  return (
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(SCENARIO_APPLY_KEYS, value)
  )
}

/**
 * A lever's keys picked out of a parameter set. Read from the lever's scenario
 * it is the patch to apply; read from the draft just before applying it is
 * the undo snapshot. Arrays are copied so a later edit can never reach back
 * into a snapshot.
 */
export function pickScenarioKeys(
  id: ScenarioId,
  params: SimulationParams
): Partial<SimulationParams> {
  const picked: Record<string, unknown> = {}
  for (const key of SCENARIO_APPLY_KEYS[id]) {
    const value = params[key]
    picked[key] = Array.isArray(value) ? value.map((entry) => ({ ...entry })) : value
  }
  return picked as Partial<SimulationParams>
}

/**
 * What "Übernehmen" on a stress lever writes into the draft: only the keys the
 * lever changes, taken from the scenario built on `base` (the parameters the
 * lever was measured against). Anything else the reader has changed since
 * stays theirs.
 */
export function buildScenarioPatch(
  id: ScenarioId,
  base: SimulationParams
): Partial<SimulationParams> {
  return buildScenarioSelection(base, [id])
}

/** Each lever acts on distinct keys in the same draft. Apply each at most
 * once. The combined projection uses the draft's original full run count. */
export function buildScenarioSelection(
  base: SimulationParams,
  ids: readonly ScenarioId[],
  options: ScenarioOptions = {}
): Partial<SimulationParams> {
  const patch: Partial<SimulationParams> = {}
  for (const { id, params } of buildScenarioParams(base, options)) {
    if (!ids.includes(id)) continue
    if (
      id === 'moreSavings' &&
      options.annualSavings !== undefined &&
      params.annualSavings === base.annualSavings
    )
      continue
    if (
      id === 'laterRetirement' &&
      options.retirementAge !== undefined &&
      params.retirementAge === base.retirementAge
    )
      continue
    if (
      id === 'lowerSpending' &&
      (options.keepExpenses?.length || options.spendingCut !== undefined) &&
      cashFlowsEqual(base.cashFlows, params.cashFlows)
    )
      continue
    Object.assign(patch, pickScenarioKeys(id, params))
  }
  return patch
}
