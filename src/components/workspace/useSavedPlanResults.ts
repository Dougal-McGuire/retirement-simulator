'use client'

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { SimulationParams, SimulationResults } from '@/types'
import { runInBackgroundSlot } from '@/lib/simulation/backgroundQueue'
import {
  planResultKey,
  recentResult,
  rememberResult,
  subscribeToPlanResults,
} from '@/lib/results/planResultsCache'
import { isUsableResults } from '@/lib/results/usableResults'
import { useSimulationStore } from '@/lib/stores/simulationStore'

/**
 * The saved plan's result, for the ghost on the chart (and the deltas beside
 * the figures) while the plan has unsaved changes.
 *
 * The store keeps one result — the working copy's — and of the saved plan
 * only its success rate. The saved plan's series live here, in memory only:
 * nothing is persisted, and a reload recomputes them (the engine is seeded,
 * so the same plan gives the same numbers).
 *
 * - Every result the store receives is remembered under the fingerprint of
 *   the params it was computed for. The run that was on screen before the
 *   first edit *is* the saved plan's result, so the ghost is there the moment
 *   the plan turns dirty, at no cost.
 * - If it is not there (a reload with a draft, a plan switched to while
 *   dirty), it is computed through the worker client with the saved plan's
 *   own params — the same seed and run count, i.e. the same market paths —
 *   on the one background queue, and only while the plan's own run is not
 *   busy. The head never waits behind it.
 */

export { resetSavedPlanResults } from '@/lib/results/planResultsCache'

const busy = () => {
  const state = useSimulationStore.getState()
  return state.isLoading || (state.pendingRun && !state.autoRunSuspended)
}

/** How often a waiting ghost run looks whether the plan's own run has finished. */
const POLL_MS = 150

/** The saved plan's results while the plan is dirty; `null` while clean or not computed yet. */
export function useSavedPlanResults(): SimulationResults | null {
  const dirty = useSimulationStore((state) => state.isDirty)
  const savedParams = useSimulationStore(
    (state) => state.plans.find((plan) => plan.id === state.activePlanId)?.params
  )
  const fingerprint = useMemo(
    () => (savedParams ? planResultKey(savedParams) : null),
    [savedParams]
  )
  // Changes only when the saved plan's own result arrives: a landing draft
  // run (another fingerprint) does not re-render the caller.
  const saved = useSyncExternalStore(
    subscribeToPlanResults,
    () => (fingerprint ? (recentResult(fingerprint)?.results ?? null) : null),
    () => null
  )

  useEffect(() => {
    if (!dirty || !savedParams || !fingerprint || recentResult(fingerprint)) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const wanted = () =>
      !cancelled && !busy() && useSimulationStore.getState().isDirty && !recentResult(fingerprint)
    const attempt = async (params: SimulationParams) => {
      if (cancelled || recentResult(fingerprint)) return
      if (!busy()) {
        try {
          const results = await runInBackgroundSlot(params, wanted)
          if (results && isUsableResults(results)) {
            rememberResult(fingerprint, { results, resultsComputedAt: Date.now() })
            return
          }
        } catch {
          // The ghost is an extra: a failed run leaves the chart without it.
          return
        }
      }
      if (!cancelled) timer = setTimeout(() => void attempt(params), POLL_MS)
    }
    void attempt(savedParams)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [dirty, savedParams, fingerprint])

  return dirty ? saved : null
}
