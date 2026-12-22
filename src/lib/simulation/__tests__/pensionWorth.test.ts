import { DEFAULT_PARAMS } from '@/types'
import { buildCashFlowSeries, pensionWorthAtAge } from '../cashFlows'
import { runMonteCarloSimulation, taxContext } from '../engine'

const plan = { ...DEFAULT_PARAMS, inflationVolatility: 0 }
const pension = plan.cashFlows.find((flow) => flow.id === 'pension-statutory')!
const context = { currentAge: 55, legalRetirementAge: 67, expectedInflation: 0.025 }

describe('pensionWorthAtAge', () => {
  it('a fixed amount loses value, one in today’s euros keeps it', () => {
    const fixed = pensionWorthAtAge(pension, 90, context)
    expect(fixed.nominal).toBe(5000)
    expect(fixed.real).toBeCloseTo(5000 / 1.025 ** 35, 6)

    const linked = { ...pension, inflationLinked: true }
    expect(pensionWorthAtAge(linked, 67, context)).toEqual({
      nominal: expect.closeTo(5000 * 1.025 ** 12, 6),
      real: 5000,
    })
  })

  it.each([
    { inflationLinked: false },
    { inflationLinked: true },
    { inflationLinked: false, growthRate: 0.01 },
    { inflationLinked: true, growthRate: -0.005 },
    { inflationLinked: false, startAge: 50, growthRate: 0.02 },
  ])('states the amounts the engine books for %o', (change) => {
    const flow = { ...pension, ...change }
    const params = {
      ...plan,
      simulationRuns: 1,
      cashFlows: plan.cashFlows.map((item) => (item.id === flow.id ? flow : item)),
    }
    const result = runMonteCarloSimulation(params)
    for (const age of [67, 90]) {
      const { nominal, real } = pensionWorthAtAge(flow, age, context)
      const row = result.ages.indexOf(age)
      expect(result.cashFlowMeans![row].pensionGross! / 12).toBeCloseTo(nominal, 4)
      expect(result.cashFlowMeansReal![row].pensionGross! / 12).toBeCloseTo(real, 4)
    }
    expect(buildCashFlowSeries([flow], 55, 90, taxContext(params))).toBeDefined()
  })
})
