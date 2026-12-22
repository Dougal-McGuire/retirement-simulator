import { parseWholeNumber } from '@/lib/utils/wholeNumber'
import { MAX_GROWTH_RATE, MAX_PENSION_INSURANCE_RATE } from '@/lib/simulation/cashFlows'

/** A field of the cash-flow form that blocks saving. */
export type CashFlowDraftIssue =
  | 'name'
  | 'amount'
  | 'start'
  | 'end'
  | 'order'
  | 'date'
  | 'growth'
  | 'taxable'
  | 'insurance'

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/** "YYYY-MM" from the two selects; either part may still be empty while editing. */
export function joinMonth(year: string, month: string): string {
  return year === '' && month === '' ? '' : `${year}-${month}`
}

export function splitMonth(value: string): { year: string; month: string } {
  const [year = '', month = ''] = value.split('-')
  return { year, month }
}

export function isCompleteMonth(value: string): boolean {
  return MONTH_PATTERN.test(value.trim())
}

export function isValidFlowAmount(amount: number): boolean {
  return Number.isFinite(amount) && Math.round(amount) > 0
}

/** Unlike a number input, retain an incomplete entry until the user can fix it.
 * Rate fields do not use grouping. Mobile keyboards can insert a
 * decimal comma even with an English UI. A blank is the plan default. */
export function flowNumber(value?: string): number | undefined {
  const raw = value?.trim().replace('−', '-').replace(',', '.')
  if (!raw) return undefined
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) ? Number(raw) : Number.NaN
}

/** Blank ages follow the plan. A partially typed age stays in the form. */
export function flowAge(value?: string): number | undefined {
  return value?.trim() ? parseWholeNumber(value) : undefined
}

/** The calendar is optional. When an age changes after a month has been
 * selected, keep the month and recompute its year, including outside the
 * projection. An incomplete age must never pick a year by accident. */
export function dateForAge(raw: string, date: string, currentAge: number, baseYear: number) {
  if (!date) return ''
  const age = flowAge(raw)
  const { month } = splitMonth(date)
  const year = age === undefined ? NaN : baseYear + age - currentAge
  return joinMonth(year >= 1000 && year <= 9999 ? String(year) : '', month)
}

function validAge(value?: number) {
  return value === undefined || (Number.isSafeInteger(value) && value >= 0)
}

/**
 * Why a draft cannot be saved, in form order (empty when it can). The form
 * used to return silently and reset anyway, so a typo threw the whole entry
 * away; now each issue marks its field and the form stays open.
 */
export function cashFlowDraftIssues(draft: {
  name: string
  /** Parsed amount (NaN when unreadable). */
  amount: number
  /** One-off only: "YYYY-MM", or "" for age-based. */
  startDate: string
  once: boolean
  startAge?: string
  endAge?: string
  /** A blank pension start follows the plan's statutory pension age. */
  pensionStart?: number
  growthRate?: string
  /** Omit when the selected tax treatment does not use a fixed share. */
  taxablePortion?: string
  /** Pensions only. */
  insuranceRate?: string
}): CashFlowDraftIssue[] {
  // Form order: the first issue is the field that gets focus. Starts before
  // today's age are meaningful, particularly for pensions already in payment.
  const issues: CashFlowDraftIssue[] = []
  if (draft.name.trim() === '') issues.push('name')
  if (!isValidFlowAmount(draft.amount)) issues.push('amount')
  const start = flowAge(draft.startAge) ?? draft.pensionStart
  const end = draft.once ? undefined : flowAge(draft.endAge)
  if (!validAge(start)) issues.push('start')
  if (!validAge(end)) issues.push('end')
  else if (start !== undefined && validAge(start) && end !== undefined && end < start)
    issues.push('order')
  // Correcting the age also supplies the missing year for a saved month.
  // Show that one correction first, retaining all other independent issues.
  const waitingForAge = !validAge(start) && /^-(0[1-9]|1[0-2])$/.test(draft.startDate)
  if (
    draft.once &&
    !waitingForAge &&
    draft.startDate.trim() !== '' &&
    !isCompleteMonth(draft.startDate)
  )
    issues.push('date')
  const growth = draft.once ? undefined : flowNumber(draft.growthRate)
  if (growth !== undefined && !(Math.abs(growth) <= MAX_GROWTH_RATE * 100)) issues.push('growth')
  const taxable = flowNumber(draft.taxablePortion)
  if (taxable !== undefined && !(taxable >= 0 && taxable <= 100)) issues.push('taxable')
  const insurance = flowNumber(draft.insuranceRate)
  if (insurance !== undefined && !(insurance >= 0 && insurance <= MAX_PENSION_INSURANCE_RATE * 100))
    issues.push('insurance')
  return issues
}
