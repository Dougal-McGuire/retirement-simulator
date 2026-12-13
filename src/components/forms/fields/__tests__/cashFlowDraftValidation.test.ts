import {
  cashFlowDraftIssues,
  isCompleteMonth,
  joinMonth,
  splitMonth,
} from '../cashFlowDraftValidation'

describe('cash-flow draft validation', () => {
  const ok = { name: 'Miete', amount: 900, startDate: '', once: false }

  it('accepts a named flow with a positive amount', () => {
    expect(cashFlowDraftIssues(ok)).toEqual([])
  })

  it('lists every blocking field in form order', () => {
    expect(cashFlowDraftIssues({ name: '  ', amount: 0, startDate: '2031-', once: true })).toEqual([
      'name',
      'amount',
      'date',
    ])
    expect(cashFlowDraftIssues({ ...ok, amount: Number.NaN })).toEqual(['amount'])
    expect(cashFlowDraftIssues({ ...ok, amount: 0.4 })).toEqual(['amount'])
  })

  it('ignores a dormant growth rate for one-off payments only', () => {
    const entry = { ...ok, growthRate: '-' }
    expect(cashFlowDraftIssues({ ...entry, once: true })).toEqual([])
    expect(cashFlowDraftIssues(entry)).toEqual(['growth'])
  })

  it('checks the month only for a one-off, and only when one was started', () => {
    expect(cashFlowDraftIssues({ ...ok, once: true, startDate: '' })).toEqual([])
    expect(cashFlowDraftIssues({ ...ok, once: true, startDate: '2031-03' })).toEqual([])
    expect(cashFlowDraftIssues({ ...ok, once: true, startDate: '-03' })).toEqual(['date'])
    expect(cashFlowDraftIssues({ ...ok, once: false, startDate: '-03' })).toEqual([])
  })

  it('distinguishes missing, fractional, and reversed ages and allows a single year', () => {
    expect(cashFlowDraftIssues({ ...ok, startAge: '68', endAge: '66' })).toEqual(['order'])
    expect(cashFlowDraftIssues({ ...ok, pensionStart: 67, endAge: '65' })).toEqual(['order'])
    expect(cashFlowDraftIssues({ ...ok, startAge: '54', endAge: '54' })).toEqual([])
    expect(cashFlowDraftIssues({ ...ok, startAge: '65.5', endAge: '-4' })).toEqual(['start', 'end'])
    expect(cashFlowDraftIssues({ ...ok, once: true, startAge: '', endAge: '-4' })).toEqual([])
    expect(cashFlowDraftIssues({ ...ok, startAge: '65', endAge: '' })).toEqual([])
  })

  it('checks the rates before normalization, including decimal commas and boundary values', () => {
    expect(cashFlowDraftIssues({ ...ok, growthRate: '50.1', taxablePortion: '101' })).toEqual([
      'growth',
      'taxable',
    ])
    expect(cashFlowDraftIssues({ ...ok, growthRate: '-50', taxablePortion: '0' })).toEqual([])
    expect(cashFlowDraftIssues({ ...ok, growthRate: '50', taxablePortion: '100' })).toEqual([])
    expect(cashFlowDraftIssues({ ...ok, growthRate: '1,5', taxablePortion: '82,5' })).toEqual([])
    expect(cashFlowDraftIssues({ ...ok, growthRate: '-', taxablePortion: '-0,1' })).toEqual([
      'growth',
      'taxable',
    ])
  })

  it('round-trips the two selects through the stored YYYY-MM', () => {
    expect(joinMonth('2031', '03')).toBe('2031-03')
    expect(joinMonth('', '')).toBe('')
    expect(splitMonth('2031-03')).toEqual({ year: '2031', month: '03' })
    expect(splitMonth('-07')).toEqual({ year: '', month: '07' })
    expect(splitMonth('')).toEqual({ year: '', month: '' })
    expect(isCompleteMonth('2031-13')).toBe(false)
    expect(isCompleteMonth('2031-12')).toBe(true)
  })
})
