'use client'

import type { RefObject } from 'react'
import { usePlanSwitch } from '@/components/workspace/PlanSwitchProvider'
import { useTranslations } from 'next-intl'
import { ScenarioPlanDialog } from '@/components/plans/ScenarioPlanDialog'
import { showActionToast } from '@/components/ui/action-toast'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { fitPlanName, planDisplayName } from '@/lib/plans/planName'
import { draftChangesFor } from '@/components/workspace/useDraftChanges'
import { suggestDuplicateName } from '@/lib/stores/plans'
import { MAX_PLANS } from '@/types'
import {
  useActivePlan,
  usePlans,
  useSaveDraftAsNewPlan,
  useSimulationStore,
} from '@/lib/stores/simulationStore'

interface SaveDraftAsPlanDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Focus target on close (the menu item that opened it unmounts). */
  returnFocusRef?: RefObject<HTMLElement | null>
  /** Enters compare mode with the source plan and the new one. */
  onCompare: (sourceId: string, newPlanId: string) => void
}

/**
 * "Änderungen als neuen Plan speichern": the working copy becomes a plan of
 * its own and the source plan goes back to its saved state — the user stays
 * on the source (as with "Als Plan speichern" on a stress lever), ready to
 * try the next variant from the same base. The toast offers the comparison
 * of the two, or switching to the new plan.
 *
 * Use the same change list as the draft count and the review dialog.
 */
export function SaveDraftAsPlanDialog({
  open,
  onOpenChange,
  returnFocusRef,
  onCompare,
}: SaveDraftAsPlanDialogProps) {
  const tp = useTranslations('plans')
  const td = useTranslations('plans.dialogs.saveDraft')
  const tToast = useTranslations('plans.toasts')
  const tFlows = useTranslations('setup.cashFlows')
  const activePlan = useActivePlan()
  const plans = usePlans()
  const saveDraftAsNewPlan = useSaveDraftAsNewPlan()
  const switchPlan = usePlanSwitch()
  const sourceName = activePlan ? planDisplayName(activePlan, tp) : tp('label')
  const limitMessage = tp('switcher.limit', { max: MAX_PLANS })
  const atLimit = plans.length >= MAX_PLANS

  const draft = useSimulationStore((state) => (open ? state.params : undefined))
  const saved = activePlan?.params
  const changes = saved && draft ? draftChangesFor(saved, draft) : []
  const only = changes.length === 1 ? changes[0] : null
  let suggestedName = ''
  if (only?.type === 'flowSwitch') {
    const name = cashFlowDisplayName(only.flow, (key) => tFlows(`defaults.${key}`))
    suggestedName = fitPlanName(td(only.to === 'off' ? 'without' : 'with', { name }))
  } else if (open) {
    suggestedName = suggestDuplicateName(
      sourceName,
      plans.map((plan) => planDisplayName(plan, tp))
    )
  }

  const confirm = (name: string) => {
    const sourceId = useSimulationStore.getState().activePlanId
    const newPlanId = saveDraftAsNewPlan(name)
    // Nothing was created: say why in the dialog rather than closing it.
    if (!newPlanId) {
      return useSimulationStore.getState().plans.length >= MAX_PLANS ? limitMessage : td('failed')
    }
    // Read the stored name back: duplicates get a suffix on the way in.
    const createdName =
      useSimulationStore.getState().plans.find((plan) => plan.id === newPlanId)?.name ?? name
    showActionToast({
      testId: 'plan-created-toast',
      replaceId: 'plan-created',
      message: tToast('draftSavedAsNew', { name: createdName, source: sourceName }),
      actions: [
        {
          label: tToast('compare'),
          tone: 'primary',
          testId: 'plan-created-toast-compare',
          onClick: (dismiss) => {
            dismiss()
            const state = useSimulationStore.getState()
            if (!state.plans.some((plan) => plan.id === newPlanId)) return
            onCompare(state.activePlanId === newPlanId ? sourceId : state.activePlanId, newPlanId)
          },
        },
        {
          label: tToast('switchToPlan'),
          testId: 'plan-created-toast-switch',
          onClick: (dismiss) => {
            dismiss()
            switchPlan(newPlanId)
          },
        },
      ],
    })
    return undefined
  }

  return (
    <ScenarioPlanDialog
      variant="draft"
      open={open}
      onOpenChange={onOpenChange}
      sourceName={sourceName}
      suggestedName={suggestedName}
      saved={saved}
      proposal={draft}
      onConfirm={confirm}
      returnFocusRef={returnFocusRef}
      blockedReason={atLimit ? limitMessage : undefined}
    />
  )
}
