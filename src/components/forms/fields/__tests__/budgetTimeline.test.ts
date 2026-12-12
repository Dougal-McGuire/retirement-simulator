import type { CashFlow } from '@/types'
import { buildDemoPlanParams } from '@/lib/plans/demoPlan'
import { buildCashFlowSeries, budgetAnnualAt } from '@/lib/simulation/cashFlows'
import { buildBudgetTimeline, budgetEntryStatus } from '../budgetTimeline'

const plan = {
  currentAge: 55,
  retirementAge: 60,
  legalRetirementAge: 67,
  endAge: 90,
  oneOffIncomeTiming: 'bookingAge' as const,
}
const item: CashFlow = {
  id: 'item',
  name: 'Rent',
  kind: 'expense',
  frequency: 'monthly',
  amount: 1000,
}

it('separates the example plan’s income periods, one-offs and regular spending', () => {
  const params = buildDemoPlanParams()
  const timeline = buildBudgetTimeline(params.cashFlows, params)
  const at = (age: number) => timeline.years[age - params.currentAge]
  expect(at(60)).toMatchObject({ income: 0, expense: 0 })
  expect(at(62)).toMatchObject({ income: 21600, pension: 0, expense: 62900 })
  expect(at(64)).toMatchObject({ income: 21600, expense: 90900 })
  expect(at(66)).toMatchObject({ income: 21600, pension: 0 })
  expect(at(67)).toMatchObject({ income: 60000, pension: 60000, expense: 62900 })
  expect(at(70)).toMatchObject({ income: 140000, pension: 60000 })
  // Entered amounts before growth or inflation, including the last year of care.
  expect(at(90).expense).toBe(89300)
  expect(at(91).expense).toBe(62900)
  expect(timeline.changes).toEqual([62, 64, 65, 67, 70, 71, 82, 91])
  expect(at(62).events).toMatchObject([
    { type: 'retirement' },
    { type: 'begins', flow: { id: 'demo-parttime' } },
  ])
  expect(at(64).events).toMatchObject([{ type: 'payment', annual: 28000 }])
  expect(at(67).events).toMatchObject([
    { type: 'begins', flow: { id: 'pension-statutory' } },
    { type: 'ends', flow: { id: 'demo-parttime' } },
  ])
  expect(at(68).events).toEqual([])
})

it('intersects windows with the inclusive horizon without moving payments into it', () => {
  const timeline = buildBudgetTimeline(
    [
      { ...item, id: 'past', frequency: 'once', startAge: 54 },
      { ...item, id: 'alreadyEnded', endAge: 54 },
      { ...item, id: 'later', startAge: 91 },
      { ...item, id: 'future', frequency: 'once', startAge: 92 },
      { ...item, id: 'first', startAge: 50, endAge: 55 },
      { ...item, id: 'last', frequency: 'once', startAge: 90 },
      { ...item, id: 'oneYear', frequency: 'annual', startAge: 61, endAge: 61 },
    ],
    plan
  )
  expect(timeline.ages).toHaveLength(36)
  expect(timeline.entries.map((entry) => entry.span)).toEqual([
    null,
    null,
    null,
    null,
    { start: 55, end: 55 },
    { start: 90, end: 90 },
    { start: 61, end: 61 },
  ])
  expect(timeline.years[0].expense).toBe(12000)
  expect(timeline.years[1].expense).toBe(0)
  expect(timeline.years[6].expense).toBe(1000)
  expect(timeline.years[35].expense).toBe(1000)
  expect(
    timeline.entries.slice(0, 4).every((entry) => budgetEntryStatus(entry, 55) === 'outside')
  ).toBe(true)
})

it('matches the engine’s scheduled expenses and salary boundary, even before retirement', () => {
  const flows: CashFlow[] = [
    item,
    { ...item, id: 'car', startAge: 56, endAge: 60 },
    { ...item, id: 'repair', frequency: 'once', startAge: 55 },
    { ...item, id: 'unused', enabled: false, startAge: 78, endAge: 80 },
  ]
  const timeline = buildBudgetTimeline(flows, plan)
  const series = buildCashFlowSeries(flows, plan.currentAge, plan.endAge, plan)
  timeline.years.forEach(({ age, expense }, i) => {
    const budget = budgetAnnualAt(series, i)
    expect(expense).toBe(
      series.expenseLinked[i] +
        series.expenseFixed[i] +
        (age < plan.retirementAge ? 0 : budget.linked + budget.fixed)
    )
  })
  expect(budgetEntryStatus(timeline.entries[0], 59)).toBe('salary')
  expect(budgetEntryStatus(timeline.entries[0], 60)).toBe('active')
  expect(budgetEntryStatus(timeline.entries[1], 61)).toBe('ended')
  expect(budgetEntryStatus(timeline.entries[3], 78)).toBe('off')
  expect(timeline.changes).toEqual([56, 60, 61])
})

it('uses the spendable year of a legacy deposit and keeps a final closing credit separate', () => {
  const gift: CashFlow = { ...item, kind: 'income', frequency: 'once', amount: 80000 }
  const flows = [
    { ...gift, id: 'past', startAge: 54 },
    { ...gift, id: 'middle', startAge: 60 },
    { ...gift, id: 'end', startAge: 90 },
  ]
  for (const timing of ['yearEnd', undefined] as const) {
    const context = { ...plan, oneOffIncomeTiming: timing }
    const timeline = buildBudgetTimeline(flows, context)
    const series = buildCashFlowSeries(flows, plan.currentAge, plan.endAge, context)
    for (const year of timeline.years) {
      expect(year.income).toBe(series.oneTimeIncomeLinkedByAge.get(year.age) ?? 0)
      expect(year.closing).toBe(year.age === plan.endAge ? series.oneTimeIncomeAtEnd.netLinked : 0)
    }
    expect(timeline.entries[0].span).toBeNull()
    expect(timeline.entries[1].span).toEqual({ start: 61, end: 61 })
    expect(budgetEntryStatus(timeline.entries[2], 90)).toBe('closing')
  }
})

it('uses the plan’s pension start when blank, plus custom dates, in a one-year horizon', () => {
  const pension: CashFlow = { ...item, kind: 'pension' }
  const timeline = buildBudgetTimeline(
    [
      pension,
      { ...pension, id: 'later', startAge: 68 },
      { ...pension, id: 'now', frequency: 'annual', startAge: 60, endAge: 67 },
    ],
    { ...plan, currentAge: 67, retirementAge: 67, endAge: 67 }
  )
  expect(timeline.ages).toEqual([67])
  expect(timeline.years[0]).toMatchObject({ pension: 13000, income: 13000, expense: 0 })
  expect(timeline.entries[0].span).toEqual({ start: 67, end: 67 })
  expect(timeline.entries[1].span).toBeNull()
  expect(timeline.changes).toEqual([])
})
