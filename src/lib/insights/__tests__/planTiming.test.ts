import { DEFAULT_PARAMS, type CashFlow, type SimulationParams } from '@/types'
import { computeBridgeAnalysis } from '../bridge'
import { buildPlanInsightMetrics } from '@/lib/simulation/planInsights'
import { buildAssumptionRows } from '@/lib/simulation/planDiff'
import { planTiming, pensionAtStart } from '../planTiming'

const statutory = DEFAULT_PARAMS.cashFlows.find((flow) => flow.kind === 'pension')!
const plan = (pensions: CashFlow[], overrides: Partial<SimulationParams> = {}) => ({
  ...DEFAULT_PARAMS,
  cashFlows: pensions,
  ...overrides,
})

it('counts whole simulated budgets including the end age', () => {
  const timeline = planTiming(DEFAULT_PARAMS)
  expect(timeline.work).toEqual({ first: 55, last: 59, years: 5 })
  expect(timeline.retirement).toEqual({ first: 60, last: 90, years: 31 })
  expect(timeline.bridge).toEqual({ first: 60, last: 66, years: 7 })
  expect(timeline.pension).toMatchObject({ age: 67, custom: false, monthly: 5000 })
  expect(planTiming(plan([], { currentAge: 59, endAge: 61 })).retirement.years).toBe(2)
})

it('uses the main pension and adds only amounts actually entered for that year', () => {
  const side: CashFlow = {
    ...statutory,
    id: 'early',
    frequency: 'annual',
    amount: 2400,
    startAge: 58,
  }
  const params = plan([
    side,
    { ...statutory, startAge: 70 },
    { ...side, id: 'later', startAge: 71 },
    { ...side, id: 'short', endAge: 69 },
    { ...side, id: 'ignored', enabled: false },
  ])
  expect(pensionAtStart(params)).toMatchObject({
    id: statutory.id,
    age: 70,
    custom: true,
    monthly: 5200,
    count: 2,
  })
  expect(planTiming(params).bridge).toEqual({ first: 60, last: 69, years: 10 })
  const fallback = plan([{ ...statutory, enabled: false }, side])
  expect(planTiming(fallback).pension).toMatchObject({ age: 58, monthly: 200 })
  expect(planTiming(fallback).bridge).toBeNull()
})

it('distinguishes no pension, a switched-off pension and an expired pension', () => {
  expect(planTiming(plan([]))).toMatchObject({ status: 'none', pension: null, bridge: null })
  expect(planTiming(plan([{ ...statutory, enabled: false }]))).toMatchObject({
    status: 'off',
    pension: null,
    bridge: null,
  })
  expect(planTiming(plan([{ ...statutory, startAge: 40, endAge: 51 }]))).toMatchObject({
    status: 'ended',
    bridge: null,
  })
})

it('keeps the comparison tables and pension summaries aligned with the timeline', () => {
  const delayed = { ...statutory, startAge: 70 }
  const side = { ...statutory, id: 'early', startAge: 58, amount: 180 }
  const off = { ...statutory, enabled: false }
  const cases = [plan([delayed, side]), plan([off]), plan([delayed], { endAge: 65 })]
  const assumptions = buildAssumptionRows(cases)
  const metrics = cases.map((params) => buildPlanInsightMetrics(params, null))
  const values = (key: string) => assumptions.find((row) => row.key === key)?.values
  expect(values('bridgeYears')).toEqual([10, 0, 6])
  expect(values('monthlyPension')).toEqual([5180, 0, 5000])
  expect(metrics.map((report) => report.bridgeYears)).toEqual(values('bridgeYears'))
  expect(metrics.map((report) => report.pensionAnnual)).toEqual([5180 * 12, 0, 5000 * 12])
  expect(buildAssumptionRows([cases[2]]).some((row) => row.key === 'pensionTaxRate')).toBe(true)
})

it('agrees with the simulator about the years before the main pension, even beyond the horizon', () => {
  for (const startAge of [58, 60, 61, 64, 65, 66, 75]) {
    const params = plan([{ ...statutory, startAge }], { endAge: 65 })
    const { retirement, bridge, status } = planTiming(params)
    const actual = computeBridgeAnalysis(params, { unit: 'nominal' })
    expect(bridge?.years ?? 0).toBe(actual.yearsInBridge)
    expect(bridge?.years ?? 0).toBeLessThanOrEqual(retirement.years)
    expect(status).toBe(startAge > 65 ? 'later' : 'active')
  }
})
