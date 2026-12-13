import { DEFAULT_PARAMS, type CashFlow } from '@/types'
import { sanitizeCashFlows } from '@/lib/simulation/cashFlows'
import { flowDraft, saveFlowDraft } from '../cashFlowEntry'

const statutory = DEFAULT_PARAMS.cashFlows!.find((flow) => flow.id === 'pension-statutory')!
const draft = (flow: CashFlow) => flowDraft(flow, 'Gesetzliche Rente', String)

describe('editing a budget entry', () => {
  it('leaves a pension linked to the plan and keeps its translated name on an amount edit', () => {
    const changed = saveFlowDraft(draft(statutory), 4100, statutory.id)
    expect(changed).toEqual({ ...statutory, amount: 4100 })
    expect(changed).not.toHaveProperty('startAge')
  })

  it('round-trips an explicit start, the full rates, indexing and a disabled switch', () => {
    const pension: CashFlow = {
      ...statutory,
      enabled: false,
      startAge: 67,
      inflationLinked: true,
      growthRate: 0.01505,
      taxablePortion: 0.81234,
    }
    const changed = saveFlowDraft(draft(pension), 4900, pension.id)
    expect(sanitizeCashFlows([changed])).toEqual([{ ...pension, amount: 4900 }])
  })

  it('does not move the age of an existing dated income when the horizon changes', () => {
    const income: CashFlow = {
      id: 'later',
      kind: 'income',
      name: 'Rent',
      frequency: 'once',
      amount: 1200,
      startDate: '2045-06',
      startAge: 99,
      note: 'Gross',
      taxTreatment: 'ordinary',
    }
    expect(saveFlowDraft(flowDraft(income, 'Rent', String), 900, income.id)).toEqual({
      ...income,
      amount: 900,
    })
  })

  it('drops annual growth when changing a recurring payment to a one-off', () => {
    const expense: CashFlow = {
      id: 'rent',
      kind: 'expense',
      name: 'Rent',
      amount: 900,
      frequency: 'monthly',
      growthRate: -0.02,
    }
    const once = { ...flowDraft(expense, 'Rent', String), frequency: 'once' as const }
    expect(saveFlowDraft(once, 900, expense.id)).not.toHaveProperty('growthRate')
    expect(saveFlowDraft({ ...once, growthRate: '12' }, 900, expense.id)).not.toHaveProperty(
      'growthRate'
    )
    expect(saveFlowDraft({ ...once, frequency: 'annual' }, 900, expense.id).growthRate).toBe(-0.02)
  })

  it('leaves a dormant rate on an existing one-off untouched when only editing its amount', () => {
    const income: CashFlow = {
      id: 'credit',
      kind: 'income',
      name: 'Credit',
      amount: 100,
      frequency: 'once',
      growthRate: 0.03,
      taxTreatment: 'ordinary',
    }
    const entry = flowDraft(income, 'Credit', String)
    expect(saveFlowDraft(entry, 110, income.id)).toEqual({ ...income, amount: 110 })
    expect(saveFlowDraft({ ...entry, growthRate: '1.5' }, 110, income.id)).toEqual({
      ...income,
      amount: 110,
    })
  })

  it('keeps entered decimals in either language and omits dormant fields', () => {
    const entry = {
      ...draft(statutory),
      name: 'Annuität',
      growthRate: '1,5',
      taxablePortion: '82.5',
      startDate: '2041-01',
      startAge: '61',
    }
    const saved = saveFlowDraft(entry, 500, 'annuity')
    expect(saved).toMatchObject({
      name: 'Annuität',
      growthRate: 0.015,
      taxablePortion: 0.825,
      startAge: 61,
    })
    expect(saved).not.toHaveProperty('nameKey')
    expect(saved).not.toHaveProperty('startDate')
  })
})
