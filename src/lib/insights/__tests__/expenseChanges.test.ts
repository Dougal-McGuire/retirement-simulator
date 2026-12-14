import { buildDemoPlanParams } from '@/lib/plans/demoPlan'
import { buildScenarioSelection, buildScenarioParams } from '@/lib/simulation/planInsights'
import { withCashFlowEnabled } from '@/lib/simulation/cashFlows'
import { expenseChanges } from '../expenseChanges'

test('the trial shows scheduled costs first and matches the actual joint proposal', () => {
  const base = buildDemoPlanParams()
  const proposal = {
    ...base,
    ...buildScenarioSelection(base, ['lowerSpending', 'laterRetirement']),
  }
  const single = buildScenarioParams(base).find(({ id }) => id === 'lowerSpending')!.params
  const changes = expenseChanges(base, proposal)
  expect(changes).toEqual(expenseChanges(base, single))
  expect(changes).toHaveLength(9)
  expect(changes[0]).toMatchObject({
    flow: { id: 'demo-care', amount: 2200, startAge: 82, endAge: 90 },
    next: 1980,
  })
  expect(changes.map(({ flow }) => flow.id)).not.toContain('demo-roof')
  expect(
    expenseChanges(base, { ...base, ...buildScenarioSelection(base, ['laterRetirement']) })
  ).toEqual([])
})

test('links by id, filters disabled and unchanged entries and retains exact spelling and cents', () => {
  const base = buildDemoPlanParams()
  const care = base.cashFlows.find((flow) => flow.id === 'demo-care')!
  const items = [
    { ...care, id: 'a', amount: 4 },
    { ...care, id: 'b', amount: 119.99 },
    withCashFlowEnabled({ ...care, id: 'c' }, false),
  ]
  const trial = { ...base, cashFlows: items }
  const next = {
    ...trial,
    cashFlows: [{ ...items[2], amount: 1 }, { ...items[1], amount: 108 }, items[0]],
  }
  expect(expenseChanges(trial, next)).toEqual([{ flow: items[1], next: 108 }])
  expect(trial.cashFlows[1].amount).toBe(119.99)
})
