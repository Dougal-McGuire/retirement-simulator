import type {
  CashFlow,
  CashFlowKind,
  CashFlowFrequency,
  IncomeTaxTreatment,
  PensionTaxMode,
} from '@/types'
import { flowAge, flowNumber } from './cashFlowDraftValidation'

/** Text stays in the form until the whole entry can be committed. */
export interface FlowDraft {
  original?: CashFlow
  kind: CashFlowKind
  name: string
  nameSeed: string
  amount: string
  frequency: CashFlowFrequency
  startAge: string
  endAge: string
  startDate: string
  inflationLinked: boolean
  growthRate: string
  taxablePortion: string
  taxTreatment: IncomeTaxTreatment
  pensionTaxMode: PensionTaxMode
  insuranceRate: string
  note: string
}

function percent(rate?: number) {
  return rate === undefined ? '' : String(Number((rate * 100).toPrecision(14)))
}

function rate(text: string, original?: number) {
  if (text === percent(original)) return original
  const parsed = flowNumber(text)
  return parsed === undefined ? undefined : parsed / 100
}

export function flowDraft(
  flow: CashFlow | undefined,
  name: string,
  format: (value: number) => string,
  kind: CashFlowKind = 'expense'
): FlowDraft {
  return {
    original: flow,
    kind: flow?.kind ?? kind,
    name,
    nameSeed: name,
    amount: flow ? format(flow.amount) : '',
    frequency: flow?.frequency ?? 'monthly',
    // Blank means "follow the plan". The effective age belongs in the
    // placeholder, never in the value saved on an unrelated edit.
    startAge: flow?.startAge?.toString() ?? '',
    endAge: flow?.endAge?.toString() ?? '',
    startDate: flow?.startDate ?? '',
    inflationLinked: flow?.inflationLinked ?? (flow?.kind ?? kind) !== 'pension',
    growthRate: percent(flow?.growthRate),
    taxablePortion: percent(flow?.taxablePortion),
    taxTreatment: flow?.taxTreatment ?? 'none',
    pensionTaxMode: flow?.pensionTaxMode ?? 'share',
    insuranceRate: percent(flow?.insuranceRate),
    note: flow?.note ?? '',
  }
}

/** Called only after validation. The date controls derive the age when the
 * year is selected. Reopening an older entry must never move it into range. */
export function saveFlowDraft(draft: FlowDraft, amount: number, id: string): CashFlow {
  const { original, kind, frequency, inflationLinked, taxTreatment, pensionTaxMode } = draft
  const pension = kind === 'pension'
  const once = !pension && frequency === 'once'
  const name = draft.name.trim()
  const keepName = original?.nameKey && name === draft.nameSeed.trim()
  const startAge = flowAge(draft.startAge)
  const endAge = once ? undefined : flowAge(draft.endAge)
  // A single payment never compounds. Keep any imported dormant value
  // on an existing one-off, but never add one from a hidden field.
  const growth = once
    ? original?.frequency === 'once'
      ? original.growthRate
      : undefined
    : rate(draft.growthRate, original?.growthRate)
  const taxable = rate(draft.taxablePortion, original?.taxablePortion)
  const insurance = rate(draft.insuranceRate, original?.insuranceRate)
  return {
    id,
    kind,
    name: keepName ? original.name : name,
    ...(keepName ? { nameKey: original.nameKey } : {}),
    amount: Math.round(amount),
    frequency: pension && frequency === 'once' ? 'monthly' : frequency,
    ...(startAge !== undefined ? { startAge } : {}),
    ...(endAge !== undefined ? { endAge } : {}),
    ...(once && draft.startDate ? { startDate: draft.startDate } : {}),
    // Pensions default to fixed. Opting in requires an explicit true.
    ...(pension || !inflationLinked || original?.inflationLinked === true
      ? { inflationLinked }
      : {}),
    ...(growth ? { growthRate: growth } : {}),
    ...(pension && pensionTaxMode === 'share' && taxable !== undefined
      ? { taxablePortion: taxable }
      : {}),
    ...(pension && pensionTaxMode !== 'share' ? { pensionTaxMode } : {}),
    ...(pension && insurance ? { insuranceRate: insurance } : {}),
    ...(pension && original?.startOptions ? { startOptions: original.startOptions } : {}),
    ...(kind === 'income' && taxTreatment !== 'none' ? { taxTreatment } : {}),
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    ...(original?.enabled === false ? { enabled: false } : {}),
  }
}
