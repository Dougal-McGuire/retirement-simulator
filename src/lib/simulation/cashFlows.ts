import {
  isCashFlowFrequency,
  isCashFlowKind,
  isIncomeTaxTreatment,
  isPensionTaxMode,
  type CashFlow,
  type CustomExpense,
  type OneTimeIncome,
  type OneOffIncomeTiming,
  type PensionStartOption,
  type SimulationParams,
  type SurvivorCase,
} from '@/types'
import {
  besteuerungsanteil,
  oneFifthRuleTax,
  ordinaryIncomeTax,
  versorgungsfreibetrag,
} from '@/lib/simulation/germanTax'
import { legacySeededExpenseNameKey } from '@/lib/plans/cashFlowName'

/**
 * Cash flows are the plan's one list of money movements. Two older shapes are
 * kept alive as *projections* of it:
 *
 *   `customExpenses`  <-> expense flows that are monthly/annual and unbounded
 *   `oneTimeIncomes`  <-> income flows with frequency `once`
 *
 * Everything a projection cannot express (an income window, a one-off expense,
 * a nominally fixed amount, extra real growth) simply has no counterpart there,
 * which is why the projections are a strict *subset* view and never the source
 * of truth.
 *
 * The two directions are reconciled in one place — {@link reconcileCashFlows} —
 * so that a caller that only knows the legacy arrays (an old persisted plan, a
 * stress lever that scales `customExpenses`, a test that overrides them) still
 * gets exactly what it asked for, while windowed flows survive untouched.
 */

/** Also used by the editor to flag a value before normalization would change it. */
export const MAX_GROWTH_RATE = 0.5
const MAX_NOTE_LENGTH = 240
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/**
 * The one pension the wizard and the legacy `monthlyPension` field talk about.
 * Any further pension (a company scheme, a partner's pension, an annuity) is
 * an ordinary `pension` flow with its own id, start age and tax share.
 */
export const STATUTORY_PENSION_FLOW_ID = 'pension-statutory'

/** False for a flow the user switched off (see `CashFlow.enabled`). */
export const isCashFlowEnabled = (flow: Pick<CashFlow, 'enabled'>): boolean =>
  flow.enabled !== false

/**
 * The flow switched on or off. "On" drops the field instead of storing
 * `true`, so switching back leaves the flow byte-identical to before.
 */
export function withCashFlowEnabled(flow: CashFlow, enabled: boolean): CashFlow {
  const { enabled: _previous, ...rest } = flow
  void _previous
  return enabled ? rest : { ...rest, enabled: false }
}
const STATUTORY_PENSION_NAME_KEY = 'statutoryPension'
const STATUTORY_PENSION_NAME = 'Statutory pension'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const finiteOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const next = Number(value)
  return Number.isFinite(next) ? next : null
}

const optionalAge = (value: unknown): number | undefined => {
  const parsed = finiteOrNull(value)
  return parsed === null ? undefined : Math.round(parsed)
}

/**
 * A flow that `customExpenses` can represent: lifetime, recurring, expense —
 * and switched on. The legacy arrays have no way to say "switched off", so a
 * disabled flow is outside their subset: the projection omits it and
 * {@link reconcileCashFlows} carries it through untouched instead of dropping
 * it for being absent from the array.
 *
 * This is also **the** line between the retirement budget and scheduled
 * flows, for the engine and for every reader of its results: a lifetime
 * recurring expense is living costs — paid out of salary while working,
 * governed by the withdrawal rule from retirement on — whatever its growth
 * rate or indexing says. Only an age window or a single payment makes an
 * expense "scheduled" (charged in the years it names, working years
 * included, outside the rule).
 */
export function isLifetimeExpenseFlow(flow: CashFlow): boolean {
  return isCashFlowEnabled(flow) && hasLifetimeExpenseShape(flow)
}

/** Lifetime recurring expense by shape alone, on or off. */
export function hasLifetimeExpenseShape(flow: CashFlow): boolean {
  return (
    flow.kind === 'expense' &&
    (flow.frequency === 'monthly' || flow.frequency === 'annual') &&
    flow.startAge === undefined &&
    flow.endAge === undefined
  )
}

/** A switched-on flow that `oneTimeIncomes` can represent (see above). */
export function isOnceIncomeFlow(flow: CashFlow): boolean {
  return isCashFlowEnabled(flow) && hasOnceIncomeShape(flow)
}

/** One-off income by shape alone, on or off. */
export function hasOnceIncomeShape(flow: CashFlow): boolean {
  return flow.kind === 'income' && flow.frequency === 'once'
}

/**
 * A single payment, switched on or off — the *shape*, for display and
 * grouping. Calculations use {@link isOnceIncomeFlow}.
 */
export function isOneOffFlow(flow: CashFlow): boolean {
  return flow.kind !== 'pension' && flow.frequency === 'once'
}

/** The flows a calculation may see: everything not switched off. */
export function enabledCashFlows(flows: readonly CashFlow[] | undefined): CashFlow[] {
  return (flows ?? []).filter(isCashFlowEnabled)
}

export function isPensionFlow(flow: CashFlow): boolean {
  return flow.kind === 'pension'
}

/** Tax and timing defaults the flows inherit from the plan. */
export interface PensionContext {
  /** Age in baseYear, needed when previewing a future pension. */
  currentAge?: number
  /** An absent marker retains the historical end-of-year convention. */
  oneOffIncomeTiming?: OneOffIncomeTiming
  legalRetirementAge: number
  pensionTaxablePortion?: number
  pensionTaxRate?: number
  /** A jointly assessed couple gets the splitting tariff on taxed income. */
  householdType?: 'single' | 'couple'
  /** One of the couple dies: a smaller budget and a survivor's pension from that age. */
  survivor?: SurvivorCase
  /**
   * Calendar year `currentAge` falls in — what turns an age into the start
   * year the German pension tables are keyed by. Defaults to this year.
   */
  baseYear?: number
  /**
   * The plan's expected inflation per year (0.025). Puts nominally fixed
   * amounts and today's-euro amounts on one scale before income tax is
   * assessed on their sum. Default 0: a euro is a euro in every year, which
   * is right for a caller without a price assumption and for a plan whose
   * taxed flows are all quoted the same way.
   */
  expectedInflation?: number
}

/** Opening age at which the deposit is spendable. Beyond endAge means a final closing credit. */
export function oneOffSpendableAge(bookedAge: number, timing?: OneOffIncomeTiming): number {
  return timing === 'bookingAge' ? bookedAge : bookedAge + 1
}

export const currentBaseYear = (): number => new Date().getFullYear()

/** Calendar year a plan age falls in. */
export function yearForAge(
  age: number,
  currentAge: number,
  context: Pick<PensionContext, 'baseYear'> = {}
): number {
  return (context.baseYear ?? currentBaseYear()) + (age - currentAge)
}

/**
 * The taxable part of one year's pension, in the euros the pension is quoted
 * in. `yearIndex` counts from the pension's first year; `grossAt` gives the
 * gross annual amount for any year index, so the frozen allowances of the two
 * German modes can be pinned to their reference year.
 */
export function pensionTaxableAnnual(
  flow: CashFlow,
  yearIndex: number,
  grossAt: (index: number) => number,
  startYear: number,
  context: PensionContext
): number {
  const gross = grossAt(yearIndex)
  const mode = flow.pensionTaxMode ?? 'share'
  if (mode === 'statutory') {
    // § 22 EStG: the tax-free amount is fixed in euros from the second year
    // on; every later increase is fully taxable.
    const share = besteuerungsanteil(startYear)
    const allowance = (1 - share) * grossAt(1)
    return Math.max(0, gross - allowance)
  }
  if (mode === 'versorgungsbezuege') {
    // § 19 Abs. 2 EStG: Freibetrag (capped) plus Zuschlag, both fixed for life.
    const { share, cap, supplement } = versorgungsfreibetrag(startYear)
    const allowance = Math.min(grossAt(0) * share, cap) + supplement
    return Math.max(0, gross - allowance)
  }
  const portion = clamp(flow.taxablePortion ?? context.pensionTaxablePortion ?? 0, 0, 1)
  return gross * portion
}

/** Above any contribution rate in sight (21.1 % in 2026); keeps a typo from eating the pension. */
export const MAX_PENSION_INSURANCE_RATE = 0.5

/** Share of a pension withheld for health and long-term-care insurance. */
export const pensionInsuranceRate = (flow: Pick<CashFlow, 'kind' | 'insuranceRate'>): number =>
  flow.kind === 'pension' ? clamp(flow.insuranceRate ?? 0, 0, MAX_PENSION_INSURANCE_RATE) : 0

/** Whether any counted pension has contributions withheld: the ledger's tax lines then hold both. */
export const withholdsInsurance = (
  flows: readonly Pick<CashFlow, 'kind' | 'amount' | 'enabled' | 'insuranceRate'>[] | undefined
): boolean =>
  (flows ?? []).some(
    (flow) => flow.enabled !== false && flow.amount > 0 && pensionInsuranceRate(flow) > 0
  )

/** What is left of a pension after income tax on its taxable share and its contributions. */
export function pensionNetFactor(flow: CashFlow, context: PensionContext): number {
  const portion = clamp(flow.taxablePortion ?? context.pensionTaxablePortion ?? 0, 0, 1)
  const rate = clamp(context.pensionTaxRate ?? 0, 0, 1)
  return Math.max(0, 1 - portion * rate - pensionInsuranceRate(flow))
}

/** First age a pension pays out: its own start, else the statutory age. */
export function pensionStartAge(flow: CashFlow, legalRetirementAge: number): number {
  return flow.startAge ?? legalRetirementAge
}

/**
 * The age the first pension starts paying — what a "pension bridge" really
 * has to reach. The statutory age when the plan has no pension at all.
 */
export function firstPensionAge(flows: readonly CashFlow[], legalRetirementAge: number): number {
  const starts = flows
    .filter((flow) => isPensionFlow(flow) && isCashFlowEnabled(flow) && flow.amount > 0)
    .map((flow) => pensionStartAge(flow, legalRetirementAge))
  return starts.length > 0 ? Math.min(...starts) : legalRetirementAge
}

const pensionMonthlyAmount = (flow: CashFlow) =>
  flow.frequency === 'annual' ? flow.amount / 12 : flow.amount

/** Use the same set of pensions for the displayed count and amount. */
export function pensionPaysAtAge(flow: CashFlow, age: number, legalRetirementAge: number) {
  if (!isPensionFlow(flow) || !isCashFlowEnabled(flow) || flow.amount <= 0) return false
  if (age < pensionStartAge(flow, legalRetirementAge)) return false
  return flow.endAge === undefined || age <= flow.endAge
}

/**
 * Gross pension income per month at `age`, in the euros each pension is quoted
 * in, split by how inflation treats it. A pension that has not started, or has
 * ended, contributes nothing.
 */
export function pensionMonthlyAtAge(
  flows: readonly CashFlow[],
  age: number,
  legalRetirementAge: number
): { fixed: number; linked: number; total: number } {
  let fixed = 0
  let linked = 0
  for (const flow of flows) {
    if (!pensionPaysAtAge(flow, age, legalRetirementAge)) continue
    if (flow.inflationLinked === true) linked += pensionMonthlyAmount(flow)
    else fixed += pensionMonthlyAmount(flow)
  }
  return { fixed, linked, total: fixed + linked }
}

/**
 * What a pension pays at `age` per occurrence (a month or a year, as entered):
 * the euros of that year and what they buy at today's prices, with the plan's
 * expected inflation. The same rules as `buildCashFlowSeries`: an indexed
 * amount is quoted in today's euros, a fixed one in the euros of its own year.
 */
export function pensionWorthAtAge(
  flow: Pick<CashFlow, 'amount' | 'growthRate' | 'inflationLinked' | 'startAge'>,
  age: number,
  context: { currentAge: number; legalRetirementAge: number; expectedInflation?: number }
): { nominal: number; real: number } {
  const start = flow.startAge ?? context.legalRetirementAge
  const quoted = Math.max(0, flow.amount) * Math.pow(1 + (flow.growthRate ?? 0), age - start)
  const level = Math.pow(
    1 + clamp(context.expectedInflation ?? 0, -0.5, 1),
    Math.max(0, age - context.currentAge)
  )
  return flow.inflationLinked === true
    ? { nominal: quoted * level, real: quoted }
    : { nominal: quoted, real: quoted / level }
}

/** Net pension income per year at `age`, after each pension's income tax and contributions. */
export function netPensionAnnualAtAge(
  flows: readonly CashFlow[],
  age: number,
  context: PensionContext
): number {
  let net = 0
  const rate = clamp(context.pensionTaxRate ?? 0, 0, 1)
  for (const flow of flows) {
    if (!isPensionFlow(flow) || !isCashFlowEnabled(flow) || flow.amount <= 0) continue
    const start = pensionStartAge(flow, context.legalRetirementAge)
    if (age < start) continue
    if (flow.endAge !== undefined && age > flow.endAge) continue
    const growth = flow.growthRate ?? 0
    const grossAt = (index: number) => pensionMonthlyAmount(flow) * 12 * Math.pow(1 + growth, index)
    const yearIndex = age - start
    const startYear = yearForAge(start, context.currentAge ?? age, context)
    const taxable = pensionTaxableAnnual(flow, yearIndex, grossAt, startYear, context)
    const gross = grossAt(yearIndex)
    net += Math.max(0, gross - taxable * rate - gross * pensionInsuranceRate(flow))
  }
  return Math.max(0, net)
}

/**
 * The statutory pension's monthly amount — what `monthlyPension` projects.
 * Zero while it is switched off: the legacy field describes the pension the
 * calculation counts.
 */
export function statutoryPensionMonthly(flows: readonly CashFlow[]): number {
  const flow = flows.find((entry) => entry.id === STATUTORY_PENSION_FLOW_ID && isPensionFlow(entry))
  return flow && isCashFlowEnabled(flow) ? pensionMonthlyAmount(flow) : 0
}

/** The statutory pension flow when the plan has one and it is switched off. */
export function isStatutoryPensionSwitchedOff(flows: readonly CashFlow[] | undefined): boolean {
  const flow = (flows ?? []).find((entry) => entry.id === STATUTORY_PENSION_FLOW_ID)
  return flow !== undefined && !isCashFlowEnabled(flow)
}

/**
 * The plan keeps pensions but every one of them is switched off, so no
 * pension counts anywhere. `null` when a pension is on, or there is none.
 * `statutory`: the one switched-off pension is the statutory one.
 */
export function switchedOffPensions(
  flows: readonly CashFlow[] | undefined
): { count: number; statutory: boolean } | null {
  const pensions = (flows ?? []).filter((flow) => flow.kind === 'pension')
  if (pensions.length === 0 || pensions.some(isCashFlowEnabled)) return null
  return {
    count: pensions.length,
    statutory: pensions.length === 1 && pensions[0].id === STATUTORY_PENSION_FLOW_ID,
  }
}

/**
 * Writes `monthlyPension` into the flow list: updates the statutory pension's
 * amount, creates it when the plan has none, removes it at zero. Everything
 * else on an existing statutory flow (start age, tax share, indexing) is kept.
 *
 * A switched-off statutory pension is outside the legacy field's reach: the
 * field projects 0 for it, so honouring a write would delete the flow on the
 * next round trip (0) or silently switch it back on (anything else). It is
 * returned untouched; the flow list is the only way to edit or re-enable it.
 */
export function withStatutoryPension(flows: readonly CashFlow[], amount: number): CashFlow[] {
  const monthly = Math.max(0, Number.isFinite(amount) ? amount : 0)
  const index = flows.findIndex((entry) => entry.id === STATUTORY_PENSION_FLOW_ID)
  if (index !== -1 && !isCashFlowEnabled(flows[index])) return [...flows]
  if (monthly <= 0) return index === -1 ? [...flows] : flows.filter((_, i) => i !== index)
  if (index === -1) {
    return [
      {
        id: STATUTORY_PENSION_FLOW_ID,
        kind: 'pension',
        nameKey: STATUTORY_PENSION_NAME_KEY,
        name: STATUTORY_PENSION_NAME,
        amount: monthly,
        frequency: 'monthly',
        inflationLinked: false,
      },
      ...flows,
    ]
  }
  const existing = flows[index]
  if (
    existing.kind === 'pension' &&
    existing.frequency === 'monthly' &&
    existing.amount === monthly
  ) {
    return [...flows]
  }
  return flows.map((entry, i) =>
    i === index ? { ...entry, kind: 'pension', frequency: 'monthly', amount: monthly } : entry
  )
}

/**
 * A lifetime expense without overrides: inflation-linked, no growth of its own.
 * These are summed into the two base totals the engine has always carried;
 * a lifetime expense with a growth rate or a fixed euro amount is the same
 * kind of thing (retirement budget) but needs a value per year.
 *
 * Deliberately not exported: whether a flow is budget or scheduled is decided
 * by its shape alone — {@link isLifetimeExpenseFlow} — everywhere. This only
 * picks how a budget flow is stored.
 */
const hasPlainBudgetTerms = (flow: CashFlow): boolean =>
  flow.inflationLinked !== false && (flow.growthRate === undefined || flow.growthRate === 0)

/** A pension statement rarely names more than ten starts. */
const MAX_START_OPTIONS = 15

/** Usable starts in ascending order, one per age; undefined when there is no choice left. */
function sanitizeStartOptions(value: unknown): PensionStartOption[] | undefined {
  if (!Array.isArray(value)) return undefined
  const byAge = new Map<number, PensionStartOption>()
  for (const entry of value.slice(0, MAX_START_OPTIONS)) {
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Record<string, unknown>
    const age = optionalAge(raw.age)
    const amount = finiteOrNull(raw.amount)
    if (age === undefined || amount === null || amount <= 0) continue
    byAge.set(age, { age, amount, ...(raw.estimated === true ? { estimated: true } : {}) })
  }
  return byAge.size > 1 ? [...byAge.values()].sort((a, b) => a.age - b.age) : undefined
}

export function sanitizeCashFlow(entry: unknown, fallbackId: string): CashFlow | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
  const raw = entry as Record<string, unknown>

  const amount = finiteOrNull(raw.amount)
  if (amount === null || amount < 0) return null

  const id = typeof raw.id === 'string' && raw.id.trim() !== '' ? raw.id.trim() : fallbackId
  const kind = isCashFlowKind(raw.kind) ? raw.kind : 'expense'
  const pension = kind === 'pension'
  // A pension is an income stream by definition — a single payment is a
  // one-off income, not a pension.
  const frequency =
    isCashFlowFrequency(raw.frequency) && !(pension && raw.frequency === 'once')
      ? raw.frequency
      : 'monthly'
  const taxablePortion = pension ? finiteOrNull(raw.taxablePortion) : null
  const taxTreatment =
    kind === 'income' && isIncomeTaxTreatment(raw.taxTreatment) && raw.taxTreatment !== 'none'
      ? raw.taxTreatment
      : undefined
  const insuranceRate = pension ? finiteOrNull(raw.insuranceRate) : null
  const startOptions = pension ? sanitizeStartOptions(raw.startOptions) : undefined
  const pensionTaxMode =
    pension && isPensionTaxMode(raw.pensionTaxMode) && raw.pensionTaxMode !== 'share'
      ? raw.pensionTaxMode
      : undefined
  const startDate =
    frequency === 'once' && typeof raw.startDate === 'string' && MONTH_PATTERN.test(raw.startDate)
      ? raw.startDate
      : undefined
  const note =
    typeof raw.note === 'string' && raw.note.trim() !== ''
      ? raw.note.trim().slice(0, MAX_NOTE_LENGTH)
      : undefined
  const name = typeof raw.name === 'string' ? raw.name : ''
  // Seeded flows carry a translation key so they follow the UI language; it
  // survives round-tripping through storage but never affects the model.
  // Expenses seeded before keys existed get theirs back by name.
  const nameKey =
    typeof raw.nameKey === 'string' && raw.nameKey.trim() !== ''
      ? raw.nameKey.trim()
      : kind === 'expense'
        ? legacySeededExpenseNameKey(name)
        : undefined
  const startAge = optionalAge(raw.startAge)
  // A window is meaningless for a single payment, and keeping a stray `endAge`
  // around would make two otherwise identical flows compare unequal.
  const endAge = frequency === 'once' ? undefined : optionalAge(raw.endAge)
  const growth = finiteOrNull(raw.growthRate)

  return {
    id,
    kind,
    name,
    ...(nameKey !== undefined ? { nameKey } : {}),
    amount: Math.max(0, amount),
    frequency,
    ...(startAge !== undefined ? { startAge } : {}),
    ...(endAge !== undefined ? { endAge } : {}),
    // Pensions are nominal unless indexing is switched on explicitly; every
    // other flow is inflation-linked unless switched off.
    ...(raw.inflationLinked === false || (pension && raw.inflationLinked !== true)
      ? { inflationLinked: false }
      : {}),
    ...(raw.inflationLinked === true ? { inflationLinked: true } : {}),
    ...(growth !== null && growth !== 0
      ? { growthRate: clamp(growth, -MAX_GROWTH_RATE, MAX_GROWTH_RATE) }
      : {}),
    ...(taxablePortion !== null ? { taxablePortion: clamp(taxablePortion, 0, 1) } : {}),
    ...(taxTreatment !== undefined ? { taxTreatment } : {}),
    ...(pensionTaxMode !== undefined ? { pensionTaxMode } : {}),
    ...(insuranceRate !== null && insuranceRate > 0
      ? { insuranceRate: Math.min(insuranceRate, MAX_PENSION_INSURANCE_RATE) }
      : {}),
    ...(startOptions !== undefined ? { startOptions } : {}),
    ...(startDate !== undefined ? { startDate } : {}),
    ...(note !== undefined ? { note } : {}),
    ...(raw.enabled === false ? { enabled: false } : {}),
  }
}

/** Drops malformed entries and makes ids unique (ids address flows in the UI). */
export function sanitizeCashFlows(value: unknown): CashFlow[] {
  if (!Array.isArray(value)) return []
  const taken = new Set<string>()

  return value
    .map((entry, index) => sanitizeCashFlow(entry, `flow-${index}`))
    .filter((flow): flow is CashFlow => flow !== null)
    .map((flow) => {
      if (!taken.has(flow.id)) {
        taken.add(flow.id)
        return flow
      }
      let suffix = 2
      while (taken.has(`${flow.id}-${suffix}`)) suffix += 1
      const id = `${flow.id}-${suffix}`
      taken.add(id)
      return { ...flow, id }
    })
}

/** Legacy expense array, permissively cleaned (matches the engine's old rules). */
function readLegacyExpenses(value: unknown): CustomExpense[] | null {
  if (!Array.isArray(value)) return null
  return value
    .map((entry, index): CustomExpense | null => {
      if (!entry || typeof entry !== 'object') return null
      const raw = entry as Record<string, unknown>
      const amount = finiteOrNull(raw.amount)
      if (amount === null || amount < 0) return null
      if (raw.interval !== 'monthly' && raw.interval !== 'annual') return null
      const name = typeof raw.name === 'string' ? raw.name : ''
      // Same recovery as `sanitizeCashFlow`: this array is authoritative for
      // the key when reconciling, so it has to agree.
      const nameKey =
        typeof raw.nameKey === 'string' && raw.nameKey.trim() !== ''
          ? raw.nameKey.trim()
          : legacySeededExpenseNameKey(name)
      return {
        id: typeof raw.id === 'string' && raw.id.trim() !== '' ? raw.id.trim() : `expense-${index}`,
        name,
        ...(nameKey !== undefined ? { nameKey } : {}),
        amount,
        interval: raw.interval,
      }
    })
    .filter((expense): expense is CustomExpense => expense !== null)
}

function readLegacyIncomes(value: unknown): OneTimeIncome[] | null {
  if (!Array.isArray(value)) return null
  return value
    .map((entry): OneTimeIncome | null => {
      if (!entry || typeof entry !== 'object') return null
      const raw = entry as Record<string, unknown>
      const amount = finiteOrNull(raw.amount)
      const age = finiteOrNull(raw.age)
      if (amount === null || amount < 0 || age === null) return null
      return {
        name: typeof raw.name === 'string' ? raw.name : '',
        age: Math.round(age),
        amount,
      }
    })
    .filter((income): income is OneTimeIncome => income !== null)
}

export function projectCustomExpenses(flows: readonly CashFlow[]): CustomExpense[] {
  return flows.filter(isLifetimeExpenseFlow).map((flow) => ({
    id: flow.id,
    name: flow.name,
    ...(flow.nameKey !== undefined ? { nameKey: flow.nameKey } : {}),
    amount: flow.amount,
    interval: flow.frequency === 'annual' ? ('annual' as const) : ('monthly' as const),
  }))
}

export function projectOneTimeIncomes(
  flows: readonly CashFlow[],
  currentAge: number
): OneTimeIncome[] {
  return flows.filter(isOnceIncomeFlow).map((flow) => ({
    name: flow.name,
    age: flow.startAge ?? currentAge,
    amount: flow.amount,
  }))
}

const incomeKey = (name: string, age: number, amount: number) => `${name}|${age}|${amount}`

/**
 * Folds the legacy arrays back into the flow list.
 *
 * When `customExpenses` / `oneTimeIncomes` are present they are authoritative
 * for *their own subset* — that is what makes `{...params, customExpenses: [x]}`
 * (stress levers, older persisted plans, tests) still mean what it says. Flows
 * they cannot express are carried through untouched, and a flow that is still
 * represented keeps its id and its extra attributes (`inflationLinked`,
 * `growthRate`), matched by id for expenses and by value for incomes.
 *
 * A switched-off flow (`enabled: false`) is never projected, so it is outside
 * every array's subset — carried through untouched like a windowed flow. The
 * arrays can neither drop, edit nor re-enable it (an expense entry naming its
 * id is absorbed; `monthlyPension` cannot reach a switched-off statutory
 * pension).
 *
 * Idempotent: reconciling params whose projections are already in sync returns
 * the same list, in the same order.
 */
export function reconcileCashFlows(params: {
  cashFlows?: unknown
  customExpenses?: unknown
  oneTimeIncomes?: unknown
  /** Legacy statutory-pension field; a number here edits the statutory flow. */
  monthlyPension?: unknown
  currentAge?: number
}): CashFlow[] {
  const sanitized = sanitizeCashFlows(params.cashFlows)
  const legacyPension = finiteOrNull(params.monthlyPension)
  const flows = legacyPension === null ? sanitized : withStatutoryPension(sanitized, legacyPension)
  const legacyExpenses = readLegacyExpenses(params.customExpenses)
  const legacyIncomes = readLegacyIncomes(params.oneTimeIncomes)
  if (!legacyExpenses && !legacyIncomes) return flows

  const currentAge = finiteOrNull(params.currentAge) ?? 0

  const expenseFlowById = new Map<string, CashFlow>()
  flows.filter(isLifetimeExpenseFlow).forEach((flow) => expenseFlowById.set(flow.id, flow))

  const incomeFlowsByValue = new Map<string, CashFlow[]>()
  flows.filter(isOnceIncomeFlow).forEach((flow) => {
    const key = incomeKey(flow.name, flow.startAge ?? currentAge, flow.amount)
    const bucket = incomeFlowsByValue.get(key)
    if (bucket) bucket.push(flow)
    else incomeFlowsByValue.set(key, [flow])
  })

  // Switched-off flows are outside the arrays' subset (they are never
  // projected), so the arrays can neither drop nor edit them. An expense entry
  // that still carries a switched-off flow's id is a stale projection (or a
  // plan-anchored rewrite such as the quick spending slider's): it is
  // absorbed, never appended as an enabled duplicate. Incomes are matched by
  // value, which is no identity — an entry equal to a switched-off income is
  // a new, switched-on income (the wizard's one-off list adds exactly that).
  const disabledExpenseIds = new Set(
    flows
      .filter((flow) => !isCashFlowEnabled(flow) && hasLifetimeExpenseShape(flow))
      .map((flow) => flow.id)
  )

  const takenIds = new Set(flows.map((flow) => flow.id))
  const uniqueId = (preferred: string) => {
    if (!takenIds.has(preferred)) {
      takenIds.add(preferred)
      return preferred
    }
    let suffix = 2
    while (takenIds.has(`${preferred}-${suffix}`)) suffix += 1
    const id = `${preferred}-${suffix}`
    takenIds.add(id)
    return id
  }

  const replacements = new Map<string, CashFlow>()
  const appended: CashFlow[] = []

  legacyExpenses?.forEach((expense) => {
    const existing = expenseFlowById.get(expense.id)
    if (existing) {
      // A legacy array that still carries the key keeps it; one that has
      // dropped it (a user rename came through the projection) drops it here
      // too, so a localised label can never outlive the user's own text.
      const { nameKey: _dropped, ...rest } = existing
      void _dropped
      replacements.set(existing.id, {
        ...rest,
        name: expense.name,
        ...(expense.nameKey !== undefined ? { nameKey: expense.nameKey } : {}),
        amount: expense.amount,
        frequency: expense.interval,
      })
      expenseFlowById.delete(expense.id)
      return
    }
    if (disabledExpenseIds.has(expense.id)) return
    appended.push({
      id: uniqueId(expense.id),
      kind: 'expense',
      name: expense.name,
      ...(expense.nameKey !== undefined ? { nameKey: expense.nameKey } : {}),
      amount: expense.amount,
      frequency: expense.interval,
    })
  })

  legacyIncomes?.forEach((income, index) => {
    const bucket = incomeFlowsByValue.get(incomeKey(income.name, income.age, income.amount))
    const existing = bucket?.shift()
    if (existing) {
      replacements.set(existing.id, existing)
      return
    }
    appended.push({
      id: uniqueId(`income-${index}`),
      kind: 'income',
      name: income.name,
      amount: income.amount,
      frequency: 'once',
      startAge: income.age,
    })
  })

  const dropped = new Set<string>()
  if (legacyExpenses) expenseFlowById.forEach((flow) => dropped.add(flow.id))
  if (legacyIncomes) {
    incomeFlowsByValue.forEach((bucket) => bucket.forEach((flow) => dropped.add(flow.id)))
  }

  const kept = flows
    .filter((flow) => !dropped.has(flow.id))
    .map((flow) => replacements.get(flow.id) ?? flow)

  return [...kept, ...appended]
}

/**
 * Reconciles the flow list and rewrites the legacy arrays from it, so the three
 * fields of a parameter set are always describing the same plan.
 *
 * Legacy-first: use it when the *arrays* carry the intent (persisted state, an
 * older client, a caller that scales `customExpenses`).
 */
export function withCashFlowProjections<T extends SimulationParams>(params: T): T {
  const cashFlows = reconcileCashFlows(params)
  return {
    ...params,
    cashFlows,
    customExpenses: projectCustomExpenses(cashFlows),
    oneTimeIncomes: projectOneTimeIncomes(cashFlows, params.currentAge),
    monthlyPension: statutoryPensionMonthly(cashFlows),
  }
}

/**
 * Same result, flows-first: the legacy arrays are *overwritten* from the flow
 * list instead of being reconciled into it.
 *
 * This is what writing `cashFlows` means — the store's `updateParams` uses it,
 * and so should anything that builds a parameter set with flows by hand.
 * Skipping it leaves stale projections that the legacy-first path would then
 * happily reconcile *back*, quietly undoing the edit.
 */
export function applyCashFlows<T extends SimulationParams>(params: T): T {
  const cashFlows = sanitizeCashFlows(params.cashFlows)
  return {
    ...params,
    cashFlows,
    customExpenses: projectCustomExpenses(cashFlows),
    oneTimeIncomes: projectOneTimeIncomes(cashFlows, params.currentAge),
    monthlyPension: statutoryPensionMonthly(cashFlows),
  }
}

/** Per-age base amounts in today's euros, split by how inflation treats them. */
export interface CashFlowSeries {
  /**
   * The retirement budget — every lifetime recurring expense — in three parts.
   * `baselineMonthly` / `baselineAnnual` are the base-year totals of the plain
   * ones (inflation-linked, no growth of their own): one figure each for the
   * whole plan. A lifetime expense with a growth rate or a fixed euro amount
   * has a different value every year and sits in `baselineExtra*`, per year
   * offset and per year (linked: today's euros; fixed: nominal euros). Growth
   * compounds from the plan's first year, so the budget arrives at retirement
   * already grown.
   *
   * Use {@link budgetAnnualAt} unless the two totals are needed separately.
   */
  baselineMonthly: number
  baselineAnnual: number
  baselineExtraLinked: number[]
  baselineExtraFixed: number[]
  /**
   * Age a one-off income is **credited** at -> its net amount, in today's
   * euros, split the same way as the recurring series. Under legacy timing
   * the deposit becomes spendable the following year. A legacy deposit
   * booked for `endAge` is in `oneTimeIncomeAtEnd` instead.
   */
  oneTimeIncomeLinkedByAge: ReadonlyMap<number, number>
  oneTimeIncomeFixedByAge: ReadonlyMap<number, number>
  /**
   * Legacy one-off income booked for `endAge` itself: credited at the end of the
   * final year, so it counts towards what is left but cannot pay for that
   * year. Net amounts and their income tax; the tax is *not* part of
   * `incomeTax*` / `oneTimeIncomeTax*`, which are priced at the year's
   * opening price level while this is priced at its closing one.
   */
  oneTimeIncomeAtEnd: {
    netLinked: number
    netFixed: number
    taxLinked: number
    taxFixed: number
  }
  /** Extra income per year offset, re-priced with inflation in the loop. */
  incomeLinked: number[]
  /** Extra income per year offset, fixed in nominal euros. */
  incomeFixed: number[]
  incomeTaxLinked: number[]
  incomeTaxFixed: number[]
  expenseLinked: number[]
  expenseFixed: number[]
  /**
   * Ledger detail only — the engine never reads these to move money. The
   * pension part of `income*` (net of its tax) and of `incomeTax*` (both with
   * the health and care contributions withheld from a pension), and the
   * income tax on one-off income, so the booked ledger can say which source
   * paid which tax without re-deriving it from the flow list.
   */
  pensionNetLinked: number[]
  pensionNetFixed: number[]
  pensionTaxLinked: number[]
  pensionTaxFixed: number[]
  oneTimeIncomeTaxLinked: number[]
  oneTimeIncomeTaxFixed: number[]
  /**
   * The year offset at which the budget steps down to one person, and to what
   * share. The `baseline*` series already contain the step; a rule that works
   * from last year's spending has to take it too.
   */
  budgetStep?: { offset: number; share: number }
  /**
   * What tax each taxed flow pays in its first paying year (a one-off: its
   * only year), keyed by flow id — for the editor to show "tax · net".
   */
  taxByFlow: ReadonlyMap<string, FlowTaxSummary>
}

export interface FlowTaxSummary {
  age: number
  gross: number
  tax: number
  net: number
}

/**
 * The retirement budget of one year offset, per year: `linked` in today's
 * euros (re-priced with the path's price level by the caller), `fixed` in
 * nominal euros.
 */
export function budgetAnnualAt(
  series: Pick<
    CashFlowSeries,
    'baselineMonthly' | 'baselineAnnual' | 'baselineExtraLinked' | 'baselineExtraFixed'
  >,
  offset: number
): { linked: number; fixed: number } {
  return {
    linked:
      series.baselineMonthly * 12 +
      series.baselineAnnual +
      (series.baselineExtraLinked[offset] ?? 0),
    fixed: series.baselineExtraFixed[offset] ?? 0,
  }
}

/** The ordinary monthly budget in today's euros. Use central inflation
 * for fixed-euro items in both the comparison and the plan's result. */
export function budgetMonthlyRealAt(
  flows: CashFlowSeries,
  offset: number,
  averageInflation: number
) {
  const budget = budgetAnnualAt(flows, offset)
  const inflation = 1 + Math.max(-0.99, averageInflation)
  return (budget.linked + budget.fixed / Math.pow(inflation, offset)) / 12
}

/**
 * Expands the flow list into per-age totals.
 *
 * Everything here is in today's euros: the year loop multiplies by that path's
 * realised price level, which is what makes an inflation-linked flow and a
 * nominally fixed one differ by a single factor at the point of use.
 *
 * **The horizon is `currentAge..endAge` and nothing is pulled into it.** A flow
 * whose window lies wholly outside is not part of the plan's future: tuition
 * that ended last year, a roof repaired three years ago, an inheritance already
 * received, care costs after the last simulated year. A recurring flow that
 * overlaps the horizon is cut to the overlap; a single payment counts only
 * when the age it is booked for is inside. Callers pass flows as the user wrote
 * them — clamping a start age to `currentAge` first is exactly what used to
 * charge those expired flows.
 *
 * A pension that started before `currentAge` pays from `currentAge` but keeps
 * its own start for everything that depends on it: the cohort year of its tax
 * tables, the reference years of its frozen allowances, and the index of its
 * extra growth.
 */
export function buildCashFlowSeries(
  flows: readonly CashFlow[],
  currentAge: number,
  endAge: number,
  /** Needed for pension flows; without it they start at `currentAge` untaxed. */
  pension: PensionContext = { legalRetirementAge: currentAge }
): CashFlowSeries {
  const years = Math.max(0, endAge - currentAge + 1)
  const incomeLinked = new Array<number>(years).fill(0)
  const incomeFixed = new Array<number>(years).fill(0)
  const incomeTaxLinked = new Array<number>(years).fill(0)
  const incomeTaxFixed = new Array<number>(years).fill(0)
  const expenseLinked = new Array<number>(years).fill(0)
  const expenseFixed = new Array<number>(years).fill(0)
  const baselineExtraLinked = new Array<number>(years).fill(0)
  const baselineExtraFixed = new Array<number>(years).fill(0)
  const pensionNetLinked = new Array<number>(years).fill(0)
  const pensionNetFixed = new Array<number>(years).fill(0)
  const pensionTaxLinked = new Array<number>(years).fill(0)
  const pensionTaxFixed = new Array<number>(years).fill(0)
  const oneTimeIncomeTaxLinked = new Array<number>(years).fill(0)
  const oneTimeIncomeTaxFixed = new Array<number>(years).fill(0)
  const oneTimeIncomeLinkedByAge = new Map<number, number>()
  const oneTimeIncomeFixedByAge = new Map<number, number>()
  const oneTimeIncomeAtEnd = { netLinked: 0, netFixed: 0, taxLinked: 0, taxFixed: 0 }
  const taxByFlow = new Map<string, FlowTaxSummary>()

  let baselineMonthly = 0
  let baselineAnnual = 0

  const splitting = pension.householdType === 'couple'
  const pensionRate = clamp(pension.pensionTaxRate ?? 0, 0, 1)

  /** One flow expanded to gross euros per year offset (today's euros). */
  interface Expanded {
    flow: CashFlow
    linked: boolean
    /**
     * Gross amount per year offset. For a one-off income (`once`) the offset
     * is the year it is booked and assessed for tax.
     */
    gross: number[]
    once: boolean
    /** Pension only: taxable part of the gross per offset. */
    taxable?: number[]
  }

  const expanded: Expanded[] = []

  const expectedInflation = 1 + clamp(pension.expectedInflation ?? 0, -0.5, 1)
  /** Expected price level at the start of year `offset`, relative to today. */
  const priceLevel = (offset: number) =>
    expectedInflation === 1 ? 1 : Math.pow(expectedInflation, offset)
  /** An amount of `entry`, quoted in its own unit, in today's euros. */
  const inTodaysEuros = (entry: Expanded, value: number, offset: number) =>
    entry.linked ? value : value / priceLevel(offset)

  for (const flow of flows) {
    // A switched-off flow stays in the plan but is invisible to the model.
    if (!isCashFlowEnabled(flow)) continue
    const amount = Math.max(0, flow.amount)

    // The retirement budget: every lifetime recurring expense, by shape. The
    // engine charges it from retirement on and hands it to the withdrawal
    // rule; before that it is paid out of salary and never touches the plan.
    if (isLifetimeExpenseFlow(flow)) {
      if (hasPlainBudgetTerms(flow)) {
        if (flow.frequency === 'annual') baselineAnnual += amount
        else baselineMonthly += amount
        continue
      }
      const perYear = flow.frequency === 'monthly' ? amount * 12 : amount
      const growth = flow.growthRate ?? 0
      const target = flow.inflationLinked !== false ? baselineExtraLinked : baselineExtraFixed
      for (let offset = 0; offset < years; offset++) {
        target[offset] += growth === 0 ? perYear : perYear * Math.pow(1 + growth, offset)
      }
      continue
    }

    if (amount <= 0) continue

    const gross = new Array<number>(years).fill(0)
    const isPension = isPensionFlow(flow)

    // Keep the booking year for the tax assessment under both timing conventions.
    if (isOnceIncomeFlow(flow)) {
      const bookedAge = flow.startAge ?? currentAge
      if (bookedAge < currentAge || bookedAge > endAge) continue
      gross[bookedAge - currentAge] = amount
      expanded.push({ flow, linked: flow.inflationLinked !== false, gross, once: true })
      continue
    }

    const perYear = flow.frequency === 'monthly' ? amount * 12 : amount
    const linked = isPension ? flow.inflationLinked === true : flow.inflationLinked !== false
    const growth = flow.growthRate ?? 0
    const originalStart = isPension
      ? pensionStartAge(flow, pension.legalRetirementAge)
      : (flow.startAge ?? currentAge)

    // A single payment (a one-off expense) happens at its own age or not at
    // all: one that lies in the past is not moved to today.
    if (flow.frequency === 'once') {
      if (originalStart < currentAge || originalStart > endAge) continue
      gross[originalStart - currentAge] = perYear
      expanded.push({ flow, linked, gross, once: false })
      continue
    }

    // A recurring flow is cut to the part of its window inside the horizon.
    const start = Math.max(currentAge, originalStart)
    const growthStart = isPension ? originalStart : start
    const last = Math.min(endAge, flow.endAge ?? endAge)
    if (start > endAge || last < start) continue

    // Extra growth compounds from the first year regardless of indexing:
    // a fixed-euro pension with 1 % grows nominally, an indexed one grows on
    // top of inflation.
    const grossAt = (index: number) =>
      growth === 0 ? perYear : perYear * Math.pow(1 + growth, index)
    for (let age = start; age <= last; age++) gross[age - currentAge] = grossAt(age - growthStart)

    let taxable: number[] | undefined
    if (isPension) {
      taxable = new Array<number>(years).fill(0)
      const startYear = yearForAge(originalStart, currentAge, pension)
      for (let age = start; age <= last; age++) {
        taxable[age - currentAge] = pensionTaxableAnnual(
          flow,
          age - originalStart,
          grossAt,
          startYear,
          pension
        )
      }
    }

    expanded.push({ flow, linked, gross, once: false, taxable })
  }

  let budgetStep: CashFlowSeries['budgetStep']
  const survivor = pension.survivor
  const widowedAt = survivor ? Math.max(0, Math.round(survivor.fromAge) - currentAge) : years
  if (survivor && widowedAt < years) {
    const share = clamp(survivor.budgetShare, 0, 1)
    budgetStep = { offset: widowedAt, share }
    // The plain budget is one figure for the whole plan, so the step is an
    // amount per year next to it, like every other budget that changes.
    const drop = (1 - share) * (baselineMonthly * 12 + baselineAnnual)
    for (let offset = widowedAt; offset < years; offset++) {
      baselineExtraLinked[offset] = baselineExtraLinked[offset] * share - drop
      baselineExtraFixed[offset] *= share
    }
    // The harder case: the larger pension is the one that ends, and a
    // survivor's pension takes its place under the same rules.
    const paidThen = (entry: Expanded) => {
      const from = Math.max(
        widowedAt,
        entry.gross.findIndex((value) => value > 0)
      )
      return inTodaysEuros(entry, entry.gross[from] ?? 0, from)
    }
    const largest = expanded
      .filter((entry) => entry.taxable)
      .reduce<Expanded | null>(
        (best, entry) => (!best || paidThen(entry) > paidThen(best) ? entry : best),
        null
      )
    const keeps = clamp(survivor.pensionShare, 0, 1)
    for (let offset = widowedAt; largest && offset < years; offset++) {
      largest.gross[offset] *= keeps
      if (largest.taxable) largest.taxable[offset] *= keeps
    }
  }

  // ---------------------------------------------------------------------
  // Income tax on taxed income flows
  //
  // One assessment per year, and that year is the one a flow is *booked* for
  // (a one-off's `gross` is indexed that way): a severance paid at 66 is taxed
  // with the income of 66, not with the pension that starts the year after —
  // whether it is taxed as ordinary income or under the one-fifth rule.
  //
  // The year's tax base is put on one scale first. Linked flows are quoted in
  // today's euros, fixed ones in the nominal euros of their year; adding the
  // two and running the sum through today's tariff taxes a fixed pension as
  // if its euros were today's (in year 20 at 2.5 % that overstates it by
  // 64 %) and pushes everything on top of it up the progression. So fixed
  // amounts are deflated to today's euros with the plan's expected inflation
  // — the tariff is assumed to be indexed, see `germanTax.ts` — the tax is
  // computed in today's euros, split over the flows by their share of the
  // base, and a fixed flow's share is turned back into the euros of its year.
  //
  // Approximation: the deflator is the plan's *expected* price level, the
  // same for every path, while the engine re-prices linked flows with each
  // path's realised one. On a path with more inflation than expected a fixed
  // amount is worth a little less than assumed here, and vice versa.
  // ---------------------------------------------------------------------
  const taxedAs = (entry: Expanded) =>
    entry.flow.kind === 'income' &&
    (entry.flow.taxTreatment === 'ordinary' || entry.flow.taxTreatment === 'oneFifth')
      ? entry.flow.taxTreatment
      : null

  // Today's euros per year: the pensions' taxable parts, all ordinary income
  // and all income under the one-fifth rule.
  const pensionBase = new Array<number>(years).fill(0)
  const ordinaryGross = new Array<number>(years).fill(0)
  const oneFifthGross = new Array<number>(years).fill(0)
  for (const entry of expanded) {
    const treatment = taxedAs(entry)
    const bucket = entry.taxable
      ? pensionBase
      : treatment === 'ordinary'
        ? ordinaryGross
        : treatment === 'oneFifth'
          ? oneFifthGross
          : null
    if (!bucket) continue
    ;(entry.taxable ?? entry.gross).forEach((value, offset) => {
      if (value > 0) bucket[offset] += inTodaysEuros(entry, value, offset)
    })
  }

  // Ordinary income is taxed jointly on top of the pensions. Everything under
  // the one-fifth rule in a year is one extraordinary sum (§ 34 EStG is
  // applied to the year's total, not per payment) on top of both — two lump
  // sums of 100,000 pay what one of 200,000 pays.
  const ordinaryTax = ordinaryGross.map((total, offset) =>
    ordinaryIncomeTax(total, pensionBase[offset], splitting)
  )
  const oneFifthTax = oneFifthGross.map((total, offset) =>
    oneFifthRuleTax(total, pensionBase[offset] + ordinaryGross[offset], splitting)
  )

  for (const entry of expanded) {
    const { flow, linked, gross, once } = entry
    const isPension = isPensionFlow(flow)
    const income = flow.kind === 'income' || isPension
    const treatment = taxedAs(entry)
    const target = once
      ? null
      : income
        ? linked
          ? incomeLinked
          : incomeFixed
        : linked
          ? expenseLinked
          : expenseFixed
    const onceTarget = linked ? oneTimeIncomeLinkedByAge : oneTimeIncomeFixedByAge

    for (let offset = 0; offset < years; offset++) {
      const amount = gross[offset]
      if (amount <= 0) continue

      let tax = 0
      if (isPension && entry.taxable) {
        // Flat effective rates, the same in any unit: income tax on the
        // taxable part, contributions on the gross amount. They are booked
        // together, as what never reaches the account.
        tax = Math.min(
          amount,
          entry.taxable[offset] * pensionRate + amount * pensionInsuranceRate(flow)
        )
      } else if (treatment) {
        // The flow's share of the year's joint tax, back in its own unit.
        const total = (treatment === 'ordinary' ? ordinaryGross : oneFifthGross)[offset]
        const jointTax = (treatment === 'ordinary' ? ordinaryTax : oneFifthTax)[offset]
        const share = total > 0 ? inTodaysEuros(entry, amount, offset) / total : 0
        tax = jointTax * share * (linked ? 1 : priceLevel(offset))
      }

      const net = Math.max(0, amount - tax)
      if (tax > 0 && !taxByFlow.has(flow.id)) {
        taxByFlow.set(flow.id, { age: currentAge + offset, gross: amount, tax, net })
      }

      if (once) {
        const age = oneOffSpendableAge(currentAge + offset, pension.oneOffIncomeTiming)
        if (age > endAge) {
          if (linked) {
            oneTimeIncomeAtEnd.netLinked += net
            oneTimeIncomeAtEnd.taxLinked += tax
          } else {
            oneTimeIncomeAtEnd.netFixed += net
            oneTimeIncomeAtEnd.taxFixed += tax
          }
          continue
        }
        const credited = age - currentAge
        ;(linked ? incomeTaxLinked : incomeTaxFixed)[credited] += tax
        ;(linked ? oneTimeIncomeTaxLinked : oneTimeIncomeTaxFixed)[credited] += tax
        onceTarget.set(age, (onceTarget.get(age) ?? 0) + net)
        continue
      }

      if (income) (linked ? incomeTaxLinked : incomeTaxFixed)[offset] += tax
      if (isPension) {
        const pensionTax = linked ? pensionTaxLinked : pensionTaxFixed
        const pensionNet = linked ? pensionNetLinked : pensionNetFixed
        pensionTax[offset] += tax
        pensionNet[offset] += net
      }
      if (target) target[offset] += net
    }
  }

  return {
    baselineMonthly,
    baselineAnnual,
    baselineExtraLinked,
    baselineExtraFixed,
    oneTimeIncomeLinkedByAge,
    oneTimeIncomeFixedByAge,
    oneTimeIncomeAtEnd,
    incomeLinked,
    incomeFixed,
    incomeTaxLinked,
    incomeTaxFixed,
    expenseLinked,
    expenseFixed,
    pensionNetLinked,
    pensionNetFixed,
    pensionTaxLinked,
    pensionTaxFixed,
    oneTimeIncomeTaxLinked,
    oneTimeIncomeTaxFixed,
    ...(budgetStep ? { budgetStep } : {}),
    taxByFlow,
  }
}

/**
 * Order-independent signature of a flow list, for identity hashes and staleness
 * checks: reordering the list in the UI must not look like a model change.
 */
export function cashFlowSignature(flows: readonly CashFlow[]): string[] {
  return flows
    .map((flow) =>
      [
        flow.id,
        flow.kind,
        flow.name,
        flow.amount,
        flow.frequency,
        flow.startAge ?? '',
        flow.endAge ?? '',
        (isPensionFlow(flow) ? flow.inflationLinked === true : flow.inflationLinked !== false)
          ? 'linked'
          : 'fixed',
        flow.growthRate ?? 0,
        flow.taxablePortion ?? '',
        flow.taxTreatment ?? '',
        flow.pensionTaxMode ?? '',
        // Appended only when set, so every existing signature (and whatever
        // fingerprint was built from it) stays byte-identical.
        ...(pensionInsuranceRate(flow) > 0 ? [`insurance:${flow.insuranceRate}`] : []),
        ...(flow.startOptions
          ? [`starts:${flow.startOptions.map(({ age, amount }) => `${age}=${amount}`).join(',')}`]
          : []),
        ...(isCashFlowEnabled(flow) ? [] : ['off']),
      ].join('|')
    )
    .sort()
}

/** True when both lists describe the same set of flows (order ignored). */
export function cashFlowsEqual(a: readonly CashFlow[], b: readonly CashFlow[]): boolean {
  if (a.length !== b.length) return false
  const left = cashFlowSignature(a)
  const right = cashFlowSignature(b)
  return left.every((value, index) => value === right[index])
}
