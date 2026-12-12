import type { CashFlow, OneOffIncomeTiming, SimulationParams } from '@/types'
import {
  hasLifetimeExpenseShape,
  hasOnceIncomeShape,
  isCashFlowEnabled,
  oneOffSpendableAge,
  pensionStartAge,
} from '@/lib/simulation/cashFlows'

export type BudgetPeriod = Pick<
  SimulationParams,
  'currentAge' | 'retirementAge' | 'legalRetirementAge' | 'endAge'
> & { oneOffIncomeTiming?: OneOffIncomeTiming }

interface BudgetEntry {
  flow: CashFlow
  /** Inclusive ages where this entry can affect the plan, even when switched off. */
  span: { start: number; end: number } | null
  atClose: boolean
  annual: number
}

type BudgetEvent =
  | { type: 'retirement' }
  | { type: 'begins' | 'payment' | 'ends' | 'closing'; flow: CashFlow; annual: number }

/** Show the dates the plan uses. An expense without dates belongs to the
 * retirement budget. A legacy deposit is assessed at its booking age but
 * only becomes available the next year, or at the very end of the plan. */
function budgetEntry(flow: CashFlow, period: BudgetPeriod): BudgetEntry {
  const { currentAge, retirementAge, legalRetirementAge, endAge, oneOffIncomeTiming } = period
  const annual = flow.amount * (flow.frequency === 'monthly' ? 12 : 1)
  if (flow.frequency === 'once') {
    const booked = flow.startAge ?? currentAge
    if (booked < currentAge || booked > endAge) return { flow, annual, span: null, atClose: false }
    const available = hasOnceIncomeShape(flow)
      ? oneOffSpendableAge(booked, oneOffIncomeTiming)
      : booked
    const age = Math.min(endAge, available)
    return { flow, annual, span: { start: age, end: age }, atClose: available > endAge }
  }
  const first = hasLifetimeExpenseShape(flow)
    ? retirementAge
    : flow.kind === 'pension'
      ? pensionStartAge(flow, legalRetirementAge)
      : (flow.startAge ?? currentAge)
  const start = Math.max(currentAge, first)
  const end = Math.min(endAge, flow.endAge ?? endAge)
  return { flow, annual, span: start <= end ? { start, end } : null, atClose: false }
}

export function budgetEntryStatus({ flow, span, atClose }: BudgetEntry, age: number) {
  if (!isCashFlowEnabled(flow)) return 'off'
  if (!span) return 'outside'
  if (age < span.start) return hasLifetimeExpenseShape(flow) ? 'salary' : 'later'
  if (age > span.end) return 'ended'
  return atClose ? 'closing' : 'active'
}

/** A schedule of the amounts entered in the editor. Each monthly amount
 * counts twelve times in an active year, each one-off just once. The
 * simulated amounts after taxes, indexation and withdrawals are in Cash flow. */
export function buildBudgetTimeline(flows: readonly CashFlow[], period: BudgetPeriod) {
  const { currentAge, retirementAge, endAge } = period
  const ages = Array.from(
    { length: Math.max(1, endAge - currentAge + 1) },
    (_, i) => currentAge + i
  )
  const entries = flows.map((flow) => budgetEntry(flow, period))
  const years = ages.map((age) => {
    const events: BudgetEvent[] = age === retirementAge ? [{ type: 'retirement' }] : []
    return { age, expense: 0, income: 0, pension: 0, closing: 0, events }
  })

  for (const { flow, span, annual, atClose } of entries) {
    if (!span || !isCashFlowEnabled(flow)) continue
    // At retirement, show one transition for the living budget instead
    // of listing every household bill as a new expense.
    const once = flow.frequency === 'once'
    if (!hasLifetimeExpenseShape(flow) && (span.start > currentAge || once)) {
      const type = atClose ? 'closing' : once ? 'payment' : 'begins'
      years[span.start - currentAge].events.push({ type, flow, annual })
    }
    if (span.end < endAge) {
      years[span.end - currentAge + 1].events.push({ type: 'ends', flow, annual })
    }
    for (let age = span.start; age <= span.end; age++) {
      const year = years[age - currentAge]
      if (atClose) year.closing += annual
      else if (flow.kind === 'expense') year.expense += annual
      else {
        year.income += annual
        if (flow.kind === 'pension') year.pension += annual
      }
    }
  }

  return {
    ages,
    entries,
    years,
    changes: years
      .filter((year) => year.age > currentAge && year.events.length)
      .map((year) => year.age),
  }
}

export type BudgetTimeline = ReturnType<typeof buildBudgetTimeline>
