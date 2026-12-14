import { buildDemoPlanParams } from '@/lib/plans/demoPlan'
import { expenseChanges } from '@/lib/insights/expenseChanges'
import { applyCashFlows, withCashFlowEnabled } from '../cashFlows'
import { buildScenarioParams, buildScenarioSelection, type ScenarioId } from '../planInsights'

const all: ScenarioId[] = ['laterRetirement', 'moreSavings', 'lowerSpending']
const base = buildDemoPlanParams()
const options = { keepExpenses: ['demo-care', 'health'] }
test('keeps individual monthly and time-limited expenses in the measured plan and the patch', () => {
  const next = buildScenarioParams(base, options).find(({ id }) => id === 'lowerSpending')!.params
  const patch = buildScenarioSelection(base, all, options)
  const proposal = { ...base, ...patch }
  expect(next.cashFlows).toEqual(proposal.cashFlows)
  expect(next.customExpenses).toEqual(proposal.customExpenses)
  expect(proposal.customExpenses.find((f) => f.id === 'health')?.amount).toBe(1300)
  expect(proposal.customExpenses.find((f) => f.id === 'food')?.amount).toBe(1080)
  expect(proposal.cashFlows.find((f) => f.id === 'demo-care')).toEqual(
    base.cashFlows.find((f) => f.id === 'demo-care')
  )
  expect(proposal.simulationRuns).toBe(base.simulationRuns)
  expect(proposal.retirementAge).toBe(64)
  expect(proposal.annualSavings).toBe(48400)
  expect(expenseChanges(base, proposal)).toHaveLength(7)
  expect(proposal).toEqual(applyCashFlows(proposal))
})

test('only touches selected items, even with repeated names, disabled flows and an annual cost', () => {
  const params = applyCashFlows({
    ...base,
    cashFlows: base.cashFlows.map((flow) =>
      flow.id === 'food'
        ? withCashFlowEnabled(flow, false)
        : flow.id === 'vacations' || flow.id === 'repairs'
          ? { ...flow, name: 'Annual bill', nameKey: undefined }
          : flow
    ),
  })
  const proposal = {
    ...params,
    ...buildScenarioSelection(params, ['lowerSpending'], { keepExpenses: ['vacations'] }),
  }
  expect(proposal.customExpenses.find((f) => f.id === 'vacations')?.amount).toBe(12000)
  expect(proposal.customExpenses.find((f) => f.id === 'repairs')?.amount).toBe(4500)
  for (const id of ['demo-roof', 'demo-parttime', 'food', 'vacations'])
    expect(proposal.cashFlows.find((f) => f.id === id)).toEqual(
      params.cashFlows.find((f) => f.id === id)
    )
  expect(buildScenarioSelection(base, ['moreSavings'], options)).toEqual({ annualSavings: 48400 })
  expect(buildScenarioSelection(base, all, { keepExpenses: [] })).toEqual(
    buildScenarioSelection(base, all)
  )
})

test('keeping every bill removes only the spending change', () => {
  const keepExpenses = base.cashFlows.filter((f) => f.kind === 'expense').map((f) => f.id)
  expect(buildScenarioSelection(base, all, { keepExpenses })).toEqual({
    annualSavings: 48400,
    retirementAge: 64,
  })
  expect(buildScenarioSelection(base, ['lowerSpending'], { keepExpenses })).toEqual({})
})
