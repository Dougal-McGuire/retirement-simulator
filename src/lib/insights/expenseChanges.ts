import type { SimulationParams } from '@/types'
import { isCashFlowEnabled, isLifetimeExpenseFlow } from '@/lib/simulation/cashFlows'

/** Read the exact amounts proposed for the draft, including any rounding.
 * Keep the plan order within each group, with limited periods first: those
 * expenses have no place in the headline monthly amount. */
export function expenseChanges(base: SimulationParams, proposal: SimulationParams) {
  const proposed = new Map((proposal.cashFlows ?? []).map((flow) => [flow.id, flow.amount]))
  return (base.cashFlows ?? [])
    .flatMap((flow) => {
      if (flow.kind !== 'expense' || flow.frequency === 'once' || !isCashFlowEnabled(flow))
        return []
      const next = proposed.get(flow.id)
      return next === undefined || next === flow.amount ? [] : [{ flow, next }]
    })
    .sort((a, b) => Number(isLifetimeExpenseFlow(a.flow)) - Number(isLifetimeExpenseFlow(b.flow)))
}
