'use client'

import { measureImpact, type Impact } from './impact'
import type { SimulationResults } from '@/types'
import { isCashFlowEnabled } from '@/lib/simulation/cashFlows'
import { buildFlowToggleParams, selectUncertainFlows } from '@/lib/simulation/uncertainFlows'
import { useImpactMeasurements } from './useLeverMeasurements'

export interface FlowImpact extends Impact {
  id: string
  /** The flow's state when measured: the run switched it the other way. */
  measuredEnabled: boolean
}

export function measureFlowImpact(
  id: string,
  measuredEnabled: boolean,
  base: SimulationResults,
  scenario: SimulationResults
): FlowImpact {
  return { id, measuredEnabled, ...measureImpact(base, scenario) }
}

/** Largest effect first — by points, or by worst-decile euros once saturated. */
export function impactMagnitude(impact: FlowImpact, saturated: boolean): number {
  return Math.abs(saturated ? impact.worstDecileDelta : impact.delta)
}

/** Measure each item in the opposite switch position, in plan-total order. */
function flowRequests(base: SimulationResults) {
  return selectUncertainFlows(base.params).flows.map((flow) => ({
    id: flow.id,
    params: buildFlowToggleParams(base.params, flow.id),
    measure: (result: SimulationResults) =>
      measureFlowImpact(flow.id, isCashFlowEnabled(flow), base, result),
  }))
}

export function useFlowMeasurements({ near }: { near: boolean }) {
  return useImpactMeasurements(near, flowRequests)
}
