import { DEFAULT_PARAMS, type CashFlow, type SimulationParams } from '@/types'
import { firstDeathMedianAge } from '@/lib/longevity/lifeTable'
import { normalizePersistedParams } from '@/lib/stores/normalizeParams'
import { buildAssumptionChecks } from '../assumptionChecks'
import { applyCashFlows, budgetAnnualAt, buildCashFlowSeries } from '../cashFlows'
import { hashSimulationParams, runMonteCarloSimulation, taxContext } from '../engine'

const flow = (patch: Partial<CashFlow> & Pick<CashFlow, 'id' | 'kind' | 'amount'>): CashFlow => ({
  name: patch.id,
  frequency: 'monthly',
  ...patch,
})
const cashFlows = [
  flow({ id: 'living', kind: 'expense', amount: 3000 }),
  flow({ id: 'holidays', kind: 'expense', amount: 6000, frequency: 'annual' }),
  flow({ id: 'rent', kind: 'expense', amount: 500, inflationLinked: false }),
  flow({ id: 'large', kind: 'pension', amount: 2000, startAge: 67, inflationLinked: true }),
  flow({ id: 'small', kind: 'pension', amount: 900, startAge: 67, inflationLinked: true }),
]
const couple: SimulationParams = applyCashFlows({
  ...DEFAULT_PARAMS,
  householdType: 'couple',
  pensionTaxRate: 0.2,
  pensionTaxablePortion: 0.8,
  averageInflation: 0.02,
  simulationRuns: 60,
  cashFlows,
})
const survivor = { fromAge: 80, budgetShare: 0.7, pensionShare: 0.55 }
const seriesOf = (params: SimulationParams) =>
  buildCashFlowSeries(params.cashFlows, params.currentAge, params.endAge, taxContext(params))

describe('one of a couple dies', () => {
  const before = seriesOf(couple)
  const after = seriesOf({ ...couple, survivor })
  const at = 80 - couple.currentAge

  it('cuts the whole budget to one share from that age on', () => {
    expect(budgetAnnualAt(after, at - 1)).toEqual(budgetAnnualAt(before, at - 1))
    for (const offset of [at, at + 5]) {
      expect(budgetAnnualAt(after, offset).linked).toBeCloseTo(42_000 * 0.7, 6)
      expect(budgetAnnualAt(after, offset).fixed).toBeCloseTo(6_000 * 0.7, 6)
    }
  })

  it('replaces the larger pension and leaves the other alone, tax included', () => {
    const net = 1 - 0.8 * 0.2
    expect(after.incomeLinked[at - 1]).toBeCloseTo(2900 * 12 * net, 6)
    expect(after.incomeLinked[at]).toBeCloseTo((2000 * 0.55 + 900) * 12 * net, 6)
    expect(after.incomeTaxLinked[at]).toBeCloseTo((2000 * 0.55 + 900) * 12 * 0.16, 6)
  })

  it('judges the larger pension in the money of that year', () => {
    // 2,100 € fixed is worth less than 2,000 € in today's euros by 80.
    const flows = cashFlows.map((entry) =>
      entry.id === 'small' ? { ...entry, amount: 2100, inflationLinked: false } : entry
    )
    const series = seriesOf({ ...couple, cashFlows: flows, survivor })
    expect(series.incomeLinked[at]).toBeCloseTo(series.incomeLinked[at - 1] * 0.55, 6)
    expect(series.incomeFixed[at]).toBeCloseTo(series.incomeFixed[at - 1], 6)
  })

  it('takes a rule that remembers last year down with it', () => {
    for (const withdrawalStrategy of ['fixedReal', 'vanguardDynamic', 'guytonKlinger'] as const) {
      const spending = (params: SimulationParams) => {
        const { ages, spendingPercentilesReal } = runMonteCarloSimulation({
          ...params,
          withdrawalStrategy,
          inflationVolatility: 0,
          roiVolatility: 0,
          currentAssets: 3_000_000,
          initialUnrealizedGain: 0,
          dsWithdrawalRate: 0.03,
        })
        return spendingPercentilesReal!.p50[ages.indexOf(80)]
      }
      const ratio = spending({ ...couple, survivor }) / spending(couple)
      expect([withdrawalStrategy, ratio > 0.65 && ratio < 0.8]).toEqual([withdrawalStrategy, true])
    }
  })

  it('is a what-if with a fingerprint of its own', () => {
    expect(hashSimulationParams({ ...couple, survivor })).not.toBe(hashSimulationParams(couple))
    expect(seriesOf(couple).budgetStep).toBeUndefined()
    // Beyond the plan nothing changes.
    const late = seriesOf({ ...couple, survivor: { ...survivor, fromAge: 99 } })
    expect(late.incomeLinked).toEqual(before.incomeLinked)
    expect(late.budgetStep).toBeUndefined()
  })
})

describe('the survivor check', () => {
  const checkOf = (params: SimulationParams) =>
    buildAssumptionChecks(params).find(({ id }) => id === 'survivor')?.params.survivor

  it('is offered to couples at the age half of them are down to one', () => {
    const age = firstDeathMedianAge(couple.currentAge)!
    expect(age).toBeGreaterThan(75)
    expect(age).toBeLessThan(85)
    expect(checkOf(couple)).toEqual({ fromAge: age, budgetShare: 0.7, pensionShare: 0.55 })
    expect(checkOf({ ...couple, householdType: 'single' })).toBeUndefined()
  })

  it('never reaches a stored plan', () => {
    expect(normalizePersistedParams({ ...couple, survivor })).not.toHaveProperty('survivor')
  })

  it('stays away when the age is outside the retirement of the plan', () => {
    expect(checkOf({ ...couple, endAge: 75 })).toBeUndefined()
    expect(checkOf({ ...couple, retirementAge: 85 })).toBeUndefined()
  })
})
