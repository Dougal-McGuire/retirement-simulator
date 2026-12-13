import { stableStringify } from '@/lib/stableStringify'
import type { SimulationParams, SimulationResults } from '@/types'
import { BASE_STORE_KEY, storageKey } from '@/lib/stores/persistenceKey'

export interface PlanResult {
  results: SimulationResults
  resultsComputedAt: number | null
}

// A few recent results, shared by plan switching and the saved line on
// the chart. These records never leave the page or enter persisted state.
const LIMIT = 6
const inputKeys = new WeakMap<SimulationParams, string>()
const entries = new Map<string, PlanResult>()
const listeners = new Set<() => void>()

/**
 * A chart-only simulation fingerprint intentionally ignores names, order
 * and some run settings. A result can also be opened as an itemised report,
 * so only reuse it for the complete original input in the same workspace.
 * Use the request params, before the engine applies its own defaults.
 */
export function planResultKey(params: SimulationParams): string {
  // Inputs are replaced on edit. Reuse the canonical text across the
  // request, response and saved line, and always resolve the current user.
  let key = inputKeys.get(params)
  if (key === undefined) {
    key = stableStringify(params)
    inputKeys.set(params, key)
  }
  return storageKey(BASE_STORE_KEY) + '|' + key
}

export function recentResult(key: string) {
  return entries.get(key)
}

/** During a long edit the saved chart is still in use, even though its
 * result can be older than every intermediate draft. Keep it within the
 * same six entries. A save or switch releases that place automatically. */
export function rememberResult(key: string, entry: PlanResult, keep?: string) {
  const known = entries.get(key)
  entries.delete(key)
  // Reusing the same seeded run keeps the chart stable. Its timestamp
  // belongs to that run and must not be changed by opening the plan.
  entries.set(key, known ?? entry)
  if (entries.size > LIMIT) {
    for (const candidate of entries.keys()) {
      if (candidate === keep) continue
      entries.delete(candidate)
      break
    }
  }
  if (!known) listeners.forEach((listener) => listener())
}

export function subscribeToPlanResults(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function resetSavedPlanResults() {
  entries.clear()
}
