'use client'

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { SimulationParams, SimulationResults, SimulationStore } from '@/types'
import { hasTimelineErrors } from '@/lib/validation/fieldValidation'
import { isUsableResults } from '@/lib/results/usableResults'
import {
  planResultKey,
  recentResult,
  rememberResult,
  subscribeToPlanResults,
} from '@/lib/results/planResultsCache'
import { runInBackgroundSlot } from '@/lib/simulation/backgroundQueue'
import { useSimulationStore } from '@/lib/stores/simulationStore'

const busy = (state: SimulationStore) =>
  state.isLoading || (state.pendingRun && !state.autoRunSuspended)

/** One exact background projection, with the same priority and cancellation
 * rules for draft previews and the saved comparison. Only the saved plan
 * joins the result cache used by the chart, Undo and plan switching. */
export function useReviewProjection(
  params: SimulationParams | null,
  kind: 'preview' | 'saved' = 'preview'
) {
  const key = params && !hasTimelineErrors(params) ? planResultKey(params) : null
  const cached = useSyncExternalStore(
    subscribeToPlanResults,
    () => (key ? (recentResult(key)?.results ?? null) : null),
    () => null
  )
  const [last, setLast] = useState<{ key: string; results: SimulationResults | null } | null>(null)
  const completed = last?.key === key ? last : null
  if (kind === 'saved' && last && (!completed || cached)) setLast(null)
  const pending = Boolean(key && !cached && !completed)
  const waiting = useSimulationStore((state) => pending && busy(state))
  const retry = useCallback(() => setLast(null), [])
  useEffect(() => {
    if (!params || !key || waiting || cached || completed) return
    let cancelled = false
    const wanted = () => !cancelled && !busy(useSimulationStore.getState()) && !recentResult(key)
    // Let several ticks in quick succession settle before using the worker.
    const timer = setTimeout(async () => {
      try {
        const results = await runInBackgroundSlot(params, wanted)
        if (!cancelled && results) {
          const usable = isUsableResults(results)
          if (usable && kind === 'saved') {
            rememberResult(key, { results, resultsComputedAt: Date.now() })
          } else {
            setLast({ key, results: usable ? results : null })
          }
        }
      } catch {
        if (!cancelled) setLast({ key, results: null })
      }
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [params, key, waiting, cached, completed, kind])

  return {
    result: cached ?? completed?.results ?? null,
    pending,
    retry: !cached && completed && !completed.results ? retry : undefined,
  }
}
