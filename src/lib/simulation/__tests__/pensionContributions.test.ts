import { DEFAULT_PARAMS, type CashFlow, type SimulationParams } from '@/types'
import {
  applyCashFlows,
  buildCashFlowSeries,
  cashFlowsEqual,
  netPensionAnnualAtAge,
  pensionNetFactor,
  sanitizeCashFlows,
  withholdsInsurance,
} from '../cashFlows'
import { runMonteCarloSimulation } from '../engine'
import { buildFlowDiffRows } from '../planDiff'

const pension: CashFlow = {
  id: 'pension-statutory',
  kind: 'pension',
  name: 'Pension',
  amount: 2000,
  frequency: 'monthly',
  startAge: 67,
  inflationLinked: true,
  taxablePortion: 0.8,
}
const insured: CashFlow = { ...pension, insuranceRate: 0.124 }
const context = { currentAge: 60, legalRetirementAge: 67, pensionTaxRate: 0.2 }

const plan = (flow: CashFlow): SimulationParams =>
  applyCashFlows({ ...DEFAULT_PARAMS, simulationRuns: 40, cashFlows: [flow] })

describe('health and care contributions of a pension', () => {
  it('come off the gross amount, next to the tax on the taxable part', () => {
    const gross = 24_000
    const tax = gross * 0.8 * 0.2
    expect(pensionNetFactor(insured, context)).toBeCloseTo(1 - 0.16 - 0.124, 12)
    expect(netPensionAnnualAtAge([insured], 67, context)).toBeCloseTo(gross * 0.876 - tax, 8)

    const series = buildCashFlowSeries([insured], 60, 90, context)
    expect(series.incomeLinked[7]).toBeCloseTo(gross * 0.876 - tax, 8)
    expect(series.pensionTaxLinked[7]).toBeCloseTo(tax + gross * 0.124, 8)
  })

  it('never take more than the pension pays', () => {
    const all = { ...insured, insuranceRate: 0.5, taxablePortion: 1 }
    const series = buildCashFlowSeries([all], 60, 90, { ...context, pensionTaxRate: 0.9 })
    expect(series.incomeLinked[7]).toBe(0)
    expect(series.pensionTaxLinked[7]).toBe(24_000)
  })

  it('leave less to live on in the booked ledger', () => {
    const net = (flow: CashFlow) => {
      const { ages, cashFlowMeansReal } = runMonteCarloSimulation(plan(flow))
      const row = cashFlowMeansReal![ages.indexOf(70)]
      return { gross: row.pensionGross!, paid: row.pensionGross! - row.pensionTax! }
    }
    const before = net(pension)
    const after = net(insured)
    expect(after.gross).toBeCloseTo(before.gross, 6)
    expect(before.paid - after.paid).toBeCloseTo(before.gross * 0.124, 6)
  })

  it('change nothing for a plan that names none', () => {
    const { insuranceRate: _none, ...stored } = insured
    void _none
    expect(sanitizeCashFlows([stored])[0]).not.toHaveProperty('insuranceRate')
    expect(withholdsInsurance([stored])).toBe(false)
    expect(cashFlowsEqual([stored], [pension])).toBe(true)
  })

  it('survive storage on pensions only, within the limit', () => {
    const [kept, capped, expense] = sanitizeCashFlows([
      insured,
      { ...insured, id: 'b', insuranceRate: 12.4 },
      { ...insured, id: 'c', kind: 'expense' },
    ])
    expect(kept.insuranceRate).toBe(0.124)
    expect(capped.insuranceRate).toBe(0.5)
    expect(expense).not.toHaveProperty('insuranceRate')
  })

  it('count as a difference between plans and between results', () => {
    expect(cashFlowsEqual([pension], [insured])).toBe(false)
    const [row] = buildFlowDiffRows([plan(pension), plan(insured)])
    expect(row.taxDiffers).toBe(true)
    expect(row.termsDiffer).toBe(false)
  })

  it('are flagged only while the pension counts', () => {
    expect(withholdsInsurance([insured])).toBe(true)
    expect(withholdsInsurance([{ ...insured, enabled: false }])).toBe(false)
  })
})
