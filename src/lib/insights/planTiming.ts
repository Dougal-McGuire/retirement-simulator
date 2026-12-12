import type { SimulationParams } from '@/types'
import { pensionMonthlyAtAge, pensionPaysAtAge } from '@/lib/simulation/cashFlows'
import { computeBridgeAnalysis } from './bridge'
import { mainPension } from './ledger'

/** Income as entered, gross, in the year the plan's main pension starts.
 * Other pensions count only if they pay in that same year. This is an input
 * summary. Projected payments after indexation or tax come from the ledger. */
export function pensionAtStart(params: Pick<SimulationParams, 'cashFlows' | 'legalRetirementAge'>) {
  const main = mainPension(params)
  if (!main) return null
  const flow = params.cashFlows.find((item) => item.id === main.id)
  return {
    id: main.id,
    age: main.startAge,
    custom: flow?.startAge !== undefined,
    end: flow?.endAge,
    count: params.cashFlows.filter((item) =>
      pensionPaysAtAge(item, main.startAge, params.legalRetirementAge)
    ).length,
    monthly: pensionMonthlyAtAge(params.cashFlows, main.startAge, params.legalRetirementAge).total,
  }
}

function period(first: number, last: number) {
  return { first, last, years: Math.max(0, last - first + 1) }
}

/** Every age on the result axis is a full budget year. The bridge sits
 * inside retirement, so the three counts must never be added together. */
export function planTiming(params: SimulationParams) {
  const { currentAge, endAge } = params
  const pension = pensionAtStart(params)
  const {
    startAge: first,
    endAge: last,
    yearsInBridge,
  } = computeBridgeAnalysis(params, {
    unit: 'nominal',
  })
  const status = !pension
    ? params.cashFlows?.some((flow) => flow.kind === 'pension' && flow.enabled === false)
      ? 'off'
      : 'none'
    : pension.age > endAge
      ? 'later'
      : pension.end !== undefined && pension.end < first
        ? 'ended'
        : 'active'
  return {
    work: period(currentAge, Math.min(endAge, first - 1)),
    retirement: period(first, endAge),
    bridge: yearsInBridge ? period(first, last) : null,
    pension,
    status,
  }
}
