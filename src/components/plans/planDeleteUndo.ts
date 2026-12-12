'use client'

import type { ReactNode } from 'react'
import { showPlanRestored } from './planFeedback'
import { planNotice } from './CompactPlanName'
import { MAX_PLANS, type Plan } from '@/types'
import { showActionToast } from '@/components/ui/action-toast'
import { toast } from '@/components/ui/toast'
import { planDisplayName } from '@/lib/plans/planName'
import { useSimulationStore } from '@/lib/stores/simulationStore'

type PlanTranslator = (key: string, values?: Record<string, string>) => string

export type RestoreRequest = {
  activeId: string
  name: string
  resume: () => void
  cancel: () => void
}

/**
 * Undo brings the saved plan back as a new record, leaving its deletion
 * tombstone intact. The working copy stays separate and local. There is only
 * one draft slot, so a second open draft requires an explicit save first.
 */
export function deletePlanWithUndo(
  plan: Plan,
  t: PlanTranslator,
  hasPendingItem?: () => boolean,
  askBeforeSaving?: (request: RestoreRequest) => void
): boolean {
  const before = useSimulationStore.getState()
  const source = before.plans.find((entry) => entry.id === plan.id)
  if (before.plans.length <= 1 || !source) return false

  const name = planDisplayName(source, t)
  const wasActive = before.activePlanId === source.id
  const draft = wasActive && before.isDirty ? before.params : null
  const { params, nameKey, name: storedName } = source
  before.deletePlan(source.id)
  if (useSimulationStore.getState().plans.some((entry) => entry.id === source.id)) return false

  const present = (message: ReactNode = planNotice(t('deleted.toast'), name)) => {
    const id = showActionToast({
      testId: 'plan-deleted-toast',
      inDialog: true,
      message,
      undo: {
        label: t('actions.undo'),
        testId: 'plan-deleted-toast-undo',
        run: () => {
          // A cancelled decision can put this same action straight back.
          if (id) toast.remove(id)
          restore()
        },
      },
    })
  }

  function restore(committedId?: string) {
    const current = useSimulationStore.getState()
    if (current.plans.length >= MAX_PLANS) {
      present(t('deleted.retry', { name }))
      return
    }
    // On the save click, the store already has the committed item while its
    // old editor ref stays mounted until the next render. Only skip that ref
    // for the plan just confirmed. A fresh draft must still be protected.
    const editing =
      current.isDirty || (committedId !== current.activePlanId && hasPendingItem?.())
        ? current.plans.find((entry) => entry.id === current.activePlanId)
        : undefined

    if (draft && editing) {
      if (!askBeforeSaving) return present()
      askBeforeSaving({
        activeId: editing.id,
        name,
        resume: () => restore(editing.id),
        cancel: () => present(),
      })
      return
    }

    const activate = wasActive && !editing
    const keepKey =
      nameKey &&
      !current.plans.some(
        (entry) => entry.nameKey === nameKey || planDisplayName(entry, t) === name
      )
    const restoredId = current.createPlan(keepKey ? storedName : name, params, {
      activate,
      nameKey: keepKey ? nameKey : undefined,
    })
    if (!restoredId) return present(t('deleted.retry', { name }))
    const state = useSimulationStore.getState()
    const restored = state.plans.find((entry) => entry.id === restoredId)
    const actualName = restored ? planDisplayName(restored, t) : name
    if (draft && state.activePlanId === restoredId) state.updateParams(draft)
    const active = editing && planDisplayName(editing, t)
    // Two full-length names can fill the entire notice area on a phone.
    // Keep the recovered plan's identifying suffix and describe the draft once.
    if (actualName.length + (active?.length ?? 0) > 40) {
      const label = editing
        ? 'deleted.keptDraft'
        : draft
          ? 'deleted.withDraft'
          : 'deleted.recovered'
      showPlanRestored(planNotice(t(label), actualName))
    } else if (active) {
      showPlanRestored(t('deleted.restoredInBackground', { name: actualName, active }))
    } else {
      showPlanRestored(
        t(draft ? 'deleted.restoredDraft' : 'deleted.restored', { name: actualName })
      )
    }
  }

  present()
  return true
}
