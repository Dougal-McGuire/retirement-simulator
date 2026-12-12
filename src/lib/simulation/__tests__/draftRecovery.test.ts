import { DEFAULT_PARAMS as plan, type CashFlow, type SimulationParams } from '@/types'
import { applyCashFlows, withCashFlowEnabled } from '../cashFlows'
import { recoverDraft } from '../draftRecovery'
import { resizeOpeningGain } from '../openingReturn'

const food = plan.cashFlows.find((flow) => flow.id === 'food')!
const pension = plan.cashFlows.find((flow) => flow.kind === 'pension')!
const withFlows = (...flows: CashFlow[]) => applyCashFlows({ ...plan, cashFlows: flows })
const withAssets = (params: SimulationParams, currentAssets: number) => ({
  ...params,
  currentAssets,
  initialUnrealizedGain: resizeOpeningGain(params, currentAssets),
})

describe('recoverDraft', () => {
  it('recovers the exact working copy if nothing has happened since', () => {
    const before = { ...plan, retirementAge: 62, simulationRuns: 1234 }
    expect(recoverDraft(plan, before, plan)).toEqual({ params: before, conflicts: [] })
  })
  it('keeps the existing object for an already-recovered change or a decision to keep everything', () => {
    const changed = { ...plan, retirementAge: 62 }
    const current = { ...plan, retirementAge: 69 }
    expect(recoverDraft(plan, changed, { ...current }).params).toEqual(current)
    expect(recoverDraft(plan, changed, current).params).toBe(current)
    expect(recoverDraft(plan, changed, changed).params).toBe(changed)
  })
  it('keeps new work, skips an edit already restored and asks only about overlaps', () => {
    const before = {
      ...plan,
      retirementAge: 62,
      annualSavings: 1234,
      averageROI: 0.04,
      simulationRuns: 401,
    }
    const latest = { ...plan, retirementAge: 63, annualSavings: 1234, averageROI: 0.02, endAge: 95 }
    const { params, conflicts } = recoverDraft(plan, before, latest)
    expect(params).toEqual({ ...latest, simulationRuns: 401 })
    expect(conflicts.map((change) => change.id)).toEqual([
      'field:retirementAge',
      'field:averageROI',
    ])
    const selected = recoverDraft(plan, before, latest, new Set(['field:retirementAge']))
    expect(selected.params).toEqual({ ...latest, retirementAge: 62, simulationRuns: 401 })
  })
  it('resolves related ages as a pair when merging them would make retirement invalid', () => {
    const earlier = { ...plan, retirementAge: 56 }
    const latest = { ...plan, currentAge: 59, endAge: 97 }
    const result = recoverDraft(plan, earlier, latest)
    expect(result.params).toEqual(latest)
    expect(result.conflicts).toHaveLength(1)
    const take = new Set([result.conflicts[0].id])
    expect(recoverDraft(plan, earlier, latest, take).params).toEqual({ ...earlier, endAge: 97 })
  })
  it('preserves the opening return when one action changes assets and another changes the return', () => {
    const baseline = { ...plan, initialUnrealizedGain: 210000 }
    const resized = withAssets(baseline, 990000)
    const changed = { ...baseline, initialUnrealizedGain: 42000 }
    for (const [a, b] of [
      [resized, changed],
      [changed, resized],
    ]) {
      const result = recoverDraft(baseline, a, b)
      expect(result.conflicts).toEqual([])
      expect(result.params).toEqual(withAssets(changed, 990000))
    }
  })
  it('does not silently drop a return or overwrite a later zero opening portfolio', () => {
    const changed = { ...plan, initialUnrealizedGain: 210000 }
    const empty = withAssets(plan, 0)
    const result = recoverDraft(plan, changed, empty)
    expect(result.params).toEqual(empty)
    expect(result.conflicts).toHaveLength(1)
    expect(recoverDraft(plan, changed, empty, new Set([result.conflicts[0].id])).params).toEqual(
      changed
    )
  })
  it('restores by id, keeping a newer item with the same name and updating legacy projections', () => {
    const later = { ...food, id: 'other', amount: 23 }
    const previous = { ...food, id: 'original', amount: 37 }
    const before = withFlows(food, previous)
    const after = withFlows(food, pension)
    const current = withFlows(food, pension, later)
    const result = recoverDraft(after, before, current)
    expect(result.conflicts).toEqual([])
    expect(result.params.cashFlows).toEqual([food, later, previous])
    expect(result.params.monthlyPension).toBe(0)
    expect(result.params.customExpenses).toEqual(withFlows(food, later, previous).customExpenses)
  })
  it('restores the original amount without switching on an item the user turned off later', () => {
    const reduced = { ...food, amount: 50 }
    const later = withCashFlowEnabled(reduced, false)
    const { params, conflicts } = recoverDraft(
      withFlows(reduced),
      withFlows(food),
      withFlows(later)
    )
    expect(conflicts).toEqual([])
    expect(params).toEqual(withFlows(withCashFlowEnabled(food, false)))
    expect(params.customExpenses).toEqual([])
  })
  it('restores a switch without undoing a later change to the terms', () => {
    const off = withCashFlowEnabled(pension, false)
    const altered = { ...pension, amount: 2500, startAge: 66 }
    const result = recoverDraft(withFlows(pension), withFlows(off), withFlows(altered))
    expect(result.conflicts).toEqual([])
    expect(result.params).toEqual(withFlows(withCashFlowEnabled(altered, false)))
  })
  it('can undo a price reduction without losing a later name, note or date for that item', () => {
    const reduced = { ...food, amount: 421 }
    const latest = {
      ...reduced,
      name: 'Food',
      nameKey: undefined,
      note: 'incl. delivery',
      endAge: 81,
    }
    const result = recoverDraft(withFlows(reduced), withFlows(food), withFlows(latest))
    expect(result.conflicts).toEqual([])
    expect(result.params).toEqual(withFlows({ ...latest, amount: food.amount }))
  })
  it('keeps new notes when resolving a price conflict, and never swaps monthly and annual amounts', () => {
    const reduced = { ...food, amount: 421 }
    const latest = { ...reduced, amount: 423, note: 'incl. delivery' }
    const take = new Set(['flow:food'])
    const result = recoverDraft(withFlows(reduced), withFlows(food), withFlows(latest), take)
    expect(result.conflicts).toHaveLength(1)
    expect(result.params).toEqual(withFlows({ ...latest, amount: food.amount }))
    const annual = withFlows({ ...reduced, frequency: 'annual' })
    const differentPeriod = recoverDraft(withFlows(reduced), withFlows(food), annual)
    expect(differentPeriod.conflicts).toHaveLength(1)
    expect(differentPeriod.params).toEqual(annual)
  })
  it('asks before deleting or replacing a changed item, and before restoring a deleted one', () => {
    const changed = { ...food, amount: 20 }
    const updated = { ...food, amount: 80, enabled: false }
    for (const [before, after, latest, expected] of [
      [withFlows(), withFlows(food), withFlows(updated), withFlows()],
      [withFlows(changed), withFlows(food), withFlows(), withFlows(changed)],
      [
        withFlows(changed),
        withFlows(food),
        withFlows(updated),
        withFlows(withCashFlowEnabled(changed, false)),
      ],
      [withFlows(changed), withFlows(), withFlows(updated), withFlows(changed)],
    ]) {
      const result = recoverDraft(after, before, latest)
      expect(result.params).toEqual(latest)
      expect(result.conflicts.map((c) => c.id)).toEqual(['flow:food'])
      expect(recoverDraft(after, before, latest, new Set(['flow:food'])).params).toEqual(expected)
    }
  })
})
