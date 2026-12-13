'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { useReviewProjection } from './useReviewProjection'

export { resetSavedPlanResults } from '@/lib/results/planResultsCache'

const ComparisonContext = createContext<ReturnType<typeof useReviewProjection> | null>(null)

/**
 * The chart, both headline surfaces, the announcer and the review need
 * the same saved result. Share one request, including a failure and retry.
 * A fresh edit usually finds the exact result already in memory. A reload
 * with a draft restores the comparison in the background, using the saved
 * plan's own inputs and path count. No results enter persistent storage.
 */
export function SavedPlanResultsProvider({ children }: { children: ReactNode }) {
  const saved = useSimulationStore((state) =>
    state.isDirty
      ? (state.plans.find((plan) => plan.id === state.activePlanId)?.params ?? null)
      : null
  )
  const { result, pending, retry } = useReviewProjection(saved, 'saved')
  const value = useMemo(() => ({ result, pending, retry }), [result, pending, retry])
  return <ComparisonContext.Provider value={value}>{children}</ComparisonContext.Provider>
}

export function useSavedComparison() {
  const comparison = useContext(ComparisonContext)
  if (!comparison) throw new Error('Saved comparisons require a SavedPlanResultsProvider')
  return comparison
}

/** The saved plan's series while the plan is dirty, or null until available. */
export function useSavedPlanResults() {
  return useSavedComparison().result
}
