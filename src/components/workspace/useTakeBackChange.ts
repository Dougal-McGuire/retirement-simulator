'use client'

import { useTranslations } from 'next-intl'
import {
  buildDraftChanges,
  draftRestoration,
  type DraftChange,
} from '@/lib/simulation/draftChanges'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { usePlanUndo } from './PlanUndo'
import type { useDraftReview } from './DraftReviewProvider'

export const undoNotice = 'review-restored-toast'

/**
 * Restoring a saved value from the input or the change list uses the
 * same checks as Review. Only the place to return focus differs.
 */
export function useTakeBackChange(
  review: ReturnType<typeof useDraftReview>,
  focusAfterRestore: (button: HTMLButtonElement) => void
) {
  const t = useTranslations('workspace.review')
  const runWithUndo = usePlanUndo()
  return (
    button: HTMLButtonElement,
    change: DraftChange,
    close?: () => HTMLButtonElement | null
  ) => {
    const state = useSimulationStore.getState()
    const saved = state.plans.find((plan) => plan.id === state.activePlanId)?.params
    if (!saved) return
    const changes = buildDraftChanges(saved, state.params)
    if (!changes.some((item) => item.id === change.id)) return
    const { params, all, losesReturn, invalidDate } = draftRestoration(
      saved,
      state.params,
      new Set([change.id]),
      changes
    )
    // An unfinished budget item could supply a newer amount while the
    // prompt is open. Let the reader confirm the actual selection then.
    if (review.pending || losesReturn || invalidDate) {
      review.open(close?.() ?? button, change.id)
      return
    }
    focusAfterRestore(button)
    runWithUndo({ testId: undoNotice, inInputs: true, message: t('done', { count: 1 }) }, () => {
      if (all) state.revertPlanDraft()
      else state.updateParams(params)
    })
  }
}
