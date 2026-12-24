import type { CashFlow, PensionStartOption } from '@/types'
import { STATUTORY_PENSION_FLOW_ID } from '@/lib/simulation/cashFlows'
import { ertragsanteil } from '@/lib/simulation/germanTax'
import type { PensionCategory, PensionContract } from './schema'

/**
 * From what a statement says to an entry in the plan. Pure arithmetic on the
 * figures that were read: the model only transcribes, every calculation is
 * made here, where it can be tested.
 */

/** § 77 Abs. 2 SGB VI: 0.3 % for every month a pension starts early. */
export const STATUTORY_REDUCTION_PER_MONTH = 0.003
/** § 36 SGB VI: the earliest old-age pension, with 35 years of insurance. */
export const STATUTORY_EARLIEST_AGE = 63

const MAX_MONTHLY = 100_000
const MAX_LUMP_SUM = 20_000_000
const MAX_NAME_LENGTH = 60

export interface ImportPlan {
  currentAge: number
  retirementAge: number
  endAge: number
  /** Calendar year of `currentAge`. */
  baseYear: number
  /** Expected inflation, for a pension that is contractually adjusted to prices. */
  inflation: number
  flows: readonly CashFlow[]
}

export type AmountBasis = 'guaranteed' | 'projected'
export type Payout = 'pension' | 'lump'

export interface ProposalStart {
  age: number
  guaranteed: number | null
  projected: number | null
  lumpGuaranteed: number | null
  lumpProjected: number | null
  /** Worked out from the deduction rule; the statement does not name this start. */
  estimated: boolean
}

export interface PensionProposal {
  provider: string
  name: string
  category: PensionCategory
  statementMonth: string | null
  starts: ProposalStart[]
  regularAge: number
  bases: AmountBasis[]
  payouts: Payout[]
  /**
   * Pension without further contributions as a share of the full one; null
   * when the statement does not say.
   */
  paidUpShare: number | null
  inflationLinked: boolean
  growthRate: number
  lastAge: number | null
  /** The plan entry this statement is about, if one is recognisable. */
  replaces: string | null
  hints: string[]
  evidence: PensionContract['evidence']
  /** The same upload holds a newer statement on what looks like the same pension. */
  outdated: boolean
}

/** What the reader settles before the entry goes into the plan. */
export interface ProposalChoice {
  name: string
  payout: Payout
  basis: AmountBasis
  startAge: number
  /** Contributions end with the plan's retirement instead of the pension's start. */
  stopContributions: boolean
  growthRate: number
  replaces: string | null
  /** An amount typed over the one that was read. */
  amount?: number
}

const amount = (value: number | null, max: number): number | null =>
  value !== null && Number.isFinite(value) && value > 0 && value <= max ? value : null

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])/

/** Plan age in the year of a payment; the engine works in whole years. */
function startAgeOf(
  option: { startMonth: string | null; startAge: number | null },
  plan: ImportPlan
): number | null {
  const year = option.startMonth && MONTH.exec(option.startMonth)?.[1]
  const age = year
    ? plan.currentAge + Number(year) - plan.baseYear
    : option.startAge !== null
      ? Math.round(option.startAge)
      : null
  return age !== null && Number.isFinite(age) && age >= 18 && age <= 110 ? age : null
}

export function buildProposal(
  contract: PensionContract,
  plan: ImportPlan,
  names: { statutory: string }
): PensionProposal | null {
  const read = contract.startOptions.flatMap((option) => {
    const age = startAgeOf(option, plan)
    const start = {
      guaranteed: amount(option.monthlyGuaranteed, MAX_MONTHLY),
      projected: amount(option.monthlyProjected, MAX_MONTHLY),
      lumpGuaranteed: amount(option.lumpSumGuaranteed, MAX_LUMP_SUM),
      lumpProjected: amount(option.lumpSumProjected, MAX_LUMP_SUM),
    }
    if (age === null || Object.values(start).every((value) => value === null)) return []
    return [{ ...start, age, estimated: false, regular: option.isRegular }]
  })
  if (read.length === 0) return null

  // Two starts in the same calendar year are one start to a yearly model.
  const byAge = new Map<number, (typeof read)[number]>()
  for (const start of read) {
    const known = byAge.get(start.age)
    if (!known || (start.regular && !known.regular)) byAge.set(start.age, start)
  }
  const documented = [...byAge.values()].sort((a, b) => a.age - b.age)
  const regular = documented.find((start) => start.regular) ?? documented[documented.length - 1]
  const statutory = contract.category === 'statutory'

  const reduction = statutory
    ? STATUTORY_REDUCTION_PER_MONTH
    : contract.reductionPercentPerMonth !== null && contract.reductionPercentPerMonth > 0
      ? contract.reductionPercentPerMonth / 100
      : null
  const earliest = Math.max(
    plan.currentAge,
    contract.earliestStartAge !== null
      ? Math.ceil(contract.earliestStartAge)
      : statutory
        ? STATUTORY_EARLIEST_AGE
        : Infinity
  )
  const estimated: ProposalStart[] = []
  if (reduction !== null) {
    for (let age = earliest; age < regular.age; age++) {
      if (byAge.has(age)) continue
      const factor = 1 - reduction * 12 * (regular.age - age)
      if (factor <= 0) continue
      estimated.push({
        age,
        guaranteed: regular.guaranteed && regular.guaranteed * factor,
        projected: regular.projected && regular.projected * factor,
        lumpGuaranteed: null,
        lumpProjected: null,
        estimated: true,
      })
    }
  }
  const starts = [...documented.map(({ regular: _regular, ...start }) => start), ...estimated].sort(
    (a, b) => a.age - b.age
  )

  const bases = (['guaranteed', 'projected'] as const).filter((basis) =>
    basis === 'guaranteed'
      ? regular.guaranteed !== null || regular.lumpGuaranteed !== null
      : regular.projected !== null || regular.lumpProjected !== null
  )
  const payouts = (['pension', 'lump'] as const).filter((payout) =>
    payout === 'pension'
      ? regular.guaranteed !== null || regular.projected !== null
      : regular.lumpGuaranteed !== null || regular.lumpProjected !== null
  )

  const full = statutory
    ? (regular.projected ?? regular.guaranteed)
    : (regular.guaranteed ?? regular.projected)
  const paidUp = amount(contract.monthlyIfContributionsStop, MAX_MONTHLY)
  const paidUpShare = paidUp !== null && full !== null && paidUp < full ? paidUp / full : null

  const percent = contract.increase.percentPerYear
  const linked = statutory || contract.priceBasis === 'today'
  const growthRate = linked
    ? 0
    : contract.increase.kind === 'fixed' && percent !== null
      ? clamp(percent / 100, 0, 0.1)
      : contract.increase.kind === 'inflation'
        ? plan.inflation
        : 0

  const name = statutory
    ? names.statutory
    : [contract.provider, contract.product]
        .map((part) => part.trim())
        .filter((part, index, all) => part && (index === 0 || !all[0].includes(part)))
        .join(' · ')
        .slice(0, MAX_NAME_LENGTH)
        .trim()
  const pensions = plan.flows.filter((flow) => flow.kind === 'pension')
  const same = statutory
    ? pensions.find((flow) => flow.id === STATUTORY_PENSION_FLOW_ID)
    : plan.flows.find(
        (flow) => flow.kind !== 'expense' && flow.name.trim().toLowerCase() === name.toLowerCase()
      )

  return {
    provider: contract.provider.trim(),
    name,
    category: contract.category,
    statementMonth:
      contract.statementMonth && MONTH.test(contract.statementMonth)
        ? contract.statementMonth.slice(0, 7)
        : null,
    starts,
    regularAge: regular.age,
    bases,
    payouts,
    paidUpShare,
    inflationLinked: linked,
    growthRate,
    lastAge:
      contract.lastPaymentAge !== null && contract.lastPaymentAge > regular.age
        ? Math.round(contract.lastPaymentAge)
        : null,
    replaces: same?.id ?? null,
    hints: contract.hints.slice(0, 5),
    evidence: contract.evidence.slice(0, 6),
    outdated: false,
  }
}

/**
 * All statements of one upload. People keep a letter per year, and counting
 * every one of them would multiply the pension: an older one on the same
 * pension is marked and goes to the end. Two of the same month stay side by
 * side, as they can be two contracts or the pensions of a couple. An entry of
 * the plan is replaced at most once, by the newest statement on it.
 */
export function buildProposals(
  contracts: readonly PensionContract[],
  plan: ImportPlan,
  names: { statutory: string }
): PensionProposal[] {
  const proposals = contracts.flatMap((contract) => buildProposal(contract, plan, names) ?? [])
  const keyOf = (proposal: PensionProposal) =>
    `${proposal.category}:${proposal.name.trim().toLowerCase()}`
  const newest = new Map<string, string>()
  for (const proposal of proposals) {
    const month = proposal.statementMonth
    if (month && month > (newest.get(keyOf(proposal)) ?? '')) newest.set(keyOf(proposal), month)
  }
  const isOutdated = (proposal: PensionProposal) =>
    proposal.statementMonth !== null &&
    proposal.statementMonth < (newest.get(keyOf(proposal)) ?? '')

  const taken = new Set<string>()
  const current = proposals
    .filter((proposal) => !isOutdated(proposal))
    .map((proposal) => {
      if (proposal.replaces === null) return proposal
      if (taken.has(proposal.replaces)) return { ...proposal, replaces: null }
      taken.add(proposal.replaces)
      return proposal
    })
  const older = proposals
    .filter(isOutdated)
    .map((proposal) => ({ ...proposal, replaces: null, outdated: true }))
  return [...current, ...older]
}

/** Careful where a guarantee exists; the statutory pension only has a projection. */
export function defaultChoice(proposal: PensionProposal): ProposalChoice {
  return {
    name: proposal.name,
    payout: proposal.payouts[0],
    basis: proposal.bases[0],
    startAge: proposal.regularAge,
    stopContributions: proposal.paidUpShare !== null,
    growthRate: proposal.growthRate,
    replaces: proposal.replaces,
  }
}

/**
 * Share of the full entitlement that is earned when contributions stop at
 * `age`: what is there today, plus an even part of what the remaining years up
 * to the regular start would add.
 */
function earnedShare(proposal: PensionProposal, age: number, plan: ImportPlan): number {
  const now = proposal.paidUpShare ?? 1
  const years = proposal.regularAge - plan.currentAge
  if (years <= 0) return 1
  return now + (1 - now) * clamp((age - plan.currentAge) / years, 0, 1)
}

/** What the plan would pay for one start, or null when the statement has no figure for it. */
export function amountAt(
  proposal: PensionProposal,
  start: ProposalStart,
  choice: Pick<ProposalChoice, 'payout' | 'basis' | 'stopContributions'>,
  plan: ImportPlan
): number | null {
  const [first, second] =
    choice.payout === 'pension'
      ? [start.guaranteed, start.projected]
      : [start.lumpGuaranteed, start.lumpProjected]
  const value = choice.basis === 'guaranteed' ? first : second
  if (value === null) return null
  const until = choice.stopContributions ? Math.min(plan.retirementAge, start.age) : start.age
  // A documented early start already leaves out the years after it; one that
  // is estimated from the regular pension still contains them.
  const included = start.estimated ? 1 : earnedShare(proposal, start.age, plan)
  return Math.round((value * earnedShare(proposal, until, plan)) / included)
}

/** The starts that can be chosen under the current payout and basis. */
export function availableStarts(
  proposal: PensionProposal,
  choice: Pick<ProposalChoice, 'payout' | 'basis' | 'stopContributions'>,
  plan: ImportPlan
): PensionStartOption[] {
  return proposal.starts.flatMap((start) => {
    const value = amountAt(proposal, start, choice, plan)
    if (value === null || value <= 0) return []
    return [{ age: start.age, amount: value, ...(start.estimated ? { estimated: true } : {}) }]
  })
}

function taxTerms(category: PensionCategory, startAge: number): Partial<CashFlow> {
  switch (category) {
    case 'statutory':
    case 'professional':
    case 'basis':
      return { pensionTaxMode: 'statutory' }
    case 'directCommitment':
    case 'civilService':
      return { pensionTaxMode: 'versorgungsbezuege' }
    // Funded from untaxed contributions, so the whole pension is taxed.
    case 'occupational':
    case 'riester':
      return { taxablePortion: 1 }
    case 'private':
      return { taxablePortion: ertragsanteil(startAge) }
    default:
      return {}
  }
}

/** A capital payment by the same categories; gains of a private contract need a look by hand. */
function lumpTax(category: PensionCategory): Partial<CashFlow> {
  if (category === 'directCommitment') return { taxTreatment: 'oneFifth' }
  if (category === 'private' || category === 'other') return {}
  return { taxTreatment: 'ordinary' }
}

/** The finished plan entry; null while the choice has no amount. */
export function proposalFlow(
  proposal: PensionProposal,
  choice: ProposalChoice,
  plan: ImportPlan,
  entry: { id: string; note: string }
): CashFlow | null {
  const starts = availableStarts(proposal, choice, plan)
  const value = choice.amount ?? starts.find((start) => start.age === choice.startAge)?.amount
  if (!value || value <= 0) return null
  const replaced = plan.flows.find((flow) => flow.id === choice.replaces)
  const name = choice.name.trim() || proposal.name
  const common = {
    id: replaced?.id ?? entry.id,
    // The seeded statutory pension keeps following the interface language.
    ...(replaced?.nameKey === 'statutoryPension' && name === proposal.name
      ? { name: replaced.name, nameKey: replaced.nameKey }
      : { name }),
    amount: Math.round(value),
    startAge: choice.startAge,
    note: entry.note,
  }
  if (choice.payout === 'lump')
    return {
      ...common,
      kind: 'income',
      frequency: 'once',
      inflationLinked: proposal.inflationLinked,
      ...lumpTax(proposal.category),
    }
  return {
    ...common,
    kind: 'pension',
    frequency: 'monthly',
    inflationLinked: proposal.inflationLinked,
    ...(proposal.lastAge !== null ? { endAge: proposal.lastAge } : {}),
    ...(choice.growthRate ? { growthRate: choice.growthRate } : {}),
    ...taxTerms(proposal.category, choice.startAge),
    ...(replaced?.insuranceRate ? { insuranceRate: replaced.insuranceRate } : {}),
    // An amount typed by hand belongs to one start only.
    ...(choice.amount === undefined && starts.length > 1 ? { startOptions: starts } : {}),
  }
}

/** Puts the entries into the latest list: replaced ones keep their place. */
export function mergeImported(
  flows: readonly CashFlow[],
  imported: readonly CashFlow[]
): CashFlow[] {
  const incoming = new Map(imported.map((flow) => [flow.id, flow]))
  const kept = flows.map((flow) => {
    const next = incoming.get(flow.id)
    incoming.delete(flow.id)
    return next ?? flow
  })
  return [...kept, ...incoming.values()]
}
