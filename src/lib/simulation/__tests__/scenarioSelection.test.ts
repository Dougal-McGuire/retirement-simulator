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

test('a joint trial can leave earlier or later without changing the preset', () => {
  for (const retirementAge of [53, 58, 63, 64, 67, 91]) {
    const trial = buildScenarioParams(base, { retirementAge }).find(
      ({ id }) => id === 'laterRetirement'
    )!
    const patch = buildScenarioSelection(base, all, { ...options, retirementAge })
    expect(trial.params.retirementAge).toBe(retirementAge)
    expect(patch.retirementAge).toBe(retirementAge)
    expect(patch.customExpenses?.find((f) => f.id === 'health')?.amount).toBe(1300)
    expect(patch.annualSavings).toBe(48400)
  }
  expect(buildScenarioSelection(base, all).retirementAge).toBe(64)
  expect(buildScenarioSelection(base, ['moreSavings'], { retirementAge: 53 })).toEqual({
    annualSavings: 48400,
  })
  expect(base.retirementAge).toBe(62)
})

test('the draft year and ages unavailable in the editor cannot silently move retirement', () => {
  for (const retirementAge of [52, 62, 92, 109, 58.4, NaN, Infinity]) {
    expect(buildScenarioSelection(base, ['laterRetirement'], { retirementAge })).toEqual({})
    expect(
      buildScenarioSelection(base, ['moreSavings', 'laterRetirement'], { retirementAge })
    ).toEqual({ annualSavings: 48400 })
  }
  const long = { ...base, endAge: 115 }
  expect(buildScenarioSelection(long, ['laterRetirement'], { retirementAge: 100 })).toEqual({
    retirementAge: 100,
  })
  expect(buildScenarioSelection(long, ['laterRetirement'], { retirementAge: 101 })).toEqual({})
})

test('joint savings trials use the exact annual amount, including zero and smaller budgets', () => {
  for (const annualSavings of [0, 24000, 50001, 60000]) {
    const trial = buildScenarioParams(base, { annualSavings }).find(
      ({ id }) => id === 'moreSavings'
    )!
    const patch = buildScenarioSelection(base, all, {
      ...options,
      retirementAge: 60,
      annualSavings,
    })
    expect(trial.params.annualSavings).toBe(annualSavings)
    expect(patch.annualSavings).toBe(annualSavings)
    expect(patch.retirementAge).toBe(60)
    expect(patch.customExpenses?.find((f) => f.id === 'health')?.amount).toBe(1300)
  }
  expect(buildScenarioSelection(base, all).annualSavings).toBe(48400)
  expect(buildScenarioSelection(base, ['laterRetirement'], { annualSavings: 123 })).toEqual({
    retirementAge: 64,
  })
  expect(
    buildScenarioSelection({ ...base, annualSavings: 0 }, ['moreSavings'], { annualSavings: 1200 })
  ).toEqual({ annualSavings: 1200 })
  expect(base.annualSavings).toBe(44000)
})

test('the original, invalid or imprecise amounts leave no savings patch', () => {
  for (const annualSavings of [44000, -1, 50.75, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(buildScenarioSelection(base, ['moreSavings'], { annualSavings })).toEqual({})
    expect(
      buildScenarioSelection(base, ['moreSavings', 'laterRetirement'], { annualSavings })
    ).toEqual({ retirementAge: 64 })
  }
})
