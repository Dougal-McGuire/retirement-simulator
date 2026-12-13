'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import type { SimulationParams, SimulationResults, SimulationStore } from '@/types'
import { isUsableResults } from '@/lib/results/usableResults'
import { planResultKey, recentResult, subscribeToPlanResults } from '@/lib/results/planResultsCache'
import { runInBackgroundSlot } from '@/lib/simulation/backgroundQueue'
import { useSimulationStore } from '@/lib/stores/simulationStore'

const busy = (state: SimulationStore) =>
  state.isLoading || (state.pendingRun && !state.autoRunSuspended)

/** Only partial selections need an extra run. Use the same input and full
 * run count as taking the changes back. Previews never enter the plan store
 * or displace one of the recent results used by Undo and plan switching. */
export function useReviewProjection(params: SimulationParams | null) {
  const waiting = useSimulationStore(busy)
  const key = params ? planResultKey(params) : null
  const cached = useSyncExternalStore(
    subscribeToPlanResults,
    () => (key ? (recentResult(key)?.results ?? null) : null),
    () => null
  )
  const [last, setLast] = useState<{ key: string; results: SimulationResults | null } | null>(null)
  const completed = last?.key === key ? last : null
  useEffect(() => {
    if (!params || !key || waiting || cached || completed) return
    let cancelled = false
    const wanted = () => !cancelled && !busy(useSimulationStore.getState()) && !recentResult(key)
    // Let several ticks in quick succession settle before using the worker.
    const timer = setTimeout(async () => {
      try {
        const results = await runInBackgroundSlot(params, wanted)
        if (!cancelled && results) {
          setLast({ key, results: isUsableResults(results) ? results : null })
        }
      } catch {
        if (!cancelled) setLast({ key, results: null })
      }
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [params, key, waiting, cached, completed])

  return {
    result: cached ?? completed?.results ?? null,
    pending: Boolean(key && !cached && !completed),
    retry: !cached && completed && !completed.results ? () => setLast(null) : undefined,
  }
}
