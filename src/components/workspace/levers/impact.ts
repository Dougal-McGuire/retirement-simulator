import { roundedPointTenth } from '@/lib/format/simulationRate'
import type { SimulationResults } from '@/types'
import { worstDecileEnds } from '@/lib/insights/leverEffects'

interface Decile {
  worstDecileEnd: number
  worstDecileDelta: number
}

/** One comparison, measured once. The two P10s are taken from the worker's
 * separate series, including differences in inflation between paths. */
export interface Impact extends Decile {
  successRate: number
  delta: number
  real?: Decile
}

function decile(before: number, after: number): Decile {
  return { worstDecileEnd: after, worstDecileDelta: after - before }
}

export function measureImpact(base: SimulationResults, scenario: SimulationResults): Impact {
  const before = worstDecileEnds(base)
  const after = worstDecileEnds(scenario)
  return {
    successRate: scenario.successRate,
    delta: scenario.successRate - base.successRate,
    ...decile(before.nominal, after.nominal),
    real: before.real !== null && after.real !== null ? decile(before.real, after.real) : undefined,
  }
}

export function impactInEuros<T extends Impact>(impact: T, real: boolean): T {
  return real && impact.real ? { ...impact, ...impact.real } : impact
}

export interface ImpactBounds {
  low: number
  high: number
}

export function shownChange(impact: Impact, saturated: boolean) {
  return saturated
    ? Math.round(impact.worstDecileEnd) -
        Math.round(impact.worstDecileEnd - impact.worstDecileDelta)
    : roundedPointTenth(impact.delta)
}

/** Use the same unit and scale throughout one list. A legacy result without
 * real P10s keeps the whole comparison explicitly in nominal euros. */
export function impactSeries<T extends Impact>(
  values: Iterable<T>,
  saturated: boolean,
  displayReal: boolean
) {
  const entries = Array.from(values)
  const real = displayReal && entries.every((entry) => entry.real !== undefined)
  const rows = entries.map((entry) => impactInEuros(entry, real))
  const changes = rows.map((row) => shownChange(row, saturated))
  const bounds = { low: Math.min(0, ...changes), high: Math.max(0, ...changes) }
  return { rows, bounds, real }
}

/** Percent positions on the shared, signed change axis. */
export function impactBar(change: number, { low, high }: ImpactBounds) {
  const span = high - low
  if (span === 0) return null
  return {
    zero: (100 * -low) / span,
    left: (100 * (Math.min(0, change) - low)) / span,
    width: (100 * Math.abs(change)) / span,
  }
}
