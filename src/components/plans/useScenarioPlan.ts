'use client'

import { useTranslations } from 'next-intl'
import { MAX_PLANS, type SimulationParams } from '@/types'
import { usePlanSwitch } from '@/components/workspace/PlanSwitchProvider'
import { useWorkspace } from '@/components/workspace/WorkspaceProvider'
import { showActionToast } from '@/components/ui/action-toast'
import { planDisplayName } from '@/lib/plans/planName'
import { useSetComparisonSelection } from '@/lib/stores/comparisonStore'
import {
  useActivePlanId,
  useCreatePlan,
  usePlans,
  useSimulationStore,
} from '@/lib/stores/simulationStore'

/** Save a lever or a withdrawal rule in the background. The active plan and
 * its draft stay open, with the same guarded switch and comparison actions. */
export function useScenarioPlan() {
  const tPlans = useTranslations('plans')
  const tToast = useTranslations('plans.toasts')
  const createPlan = useCreatePlan()
  const switchPlan = usePlanSwitch()
  const setComparisonSelection = useSetComparisonSelection()
  const plans = usePlans()
  const activePlanId = useActivePlanId()
  const { enterCompare } = useWorkspace()
  const atPlanLimit = plans.length >= MAX_PLANS
  const activePlan = plans.find((plan) => plan.id === activePlanId)
  const sourceName = activePlan ? planDisplayName(activePlan, tPlans) : tPlans('label')
  const limitMessage = tPlans('switcher.limit', { max: MAX_PLANS })
  const saveScenario = (
    name: string,
    proposal: SimulationParams,
    invoker: HTMLElement | null
  ): string | undefined => {
    const sourceId = activePlanId
    const newPlanId = createPlan(name, proposal, { activate: false })
    // Nothing was created (the plan limit): the dialog says so and stays open.
    if (!newPlanId) return limitMessage

    setComparisonSelection([sourceId, newPlanId].filter(Boolean))

    // Read the stored name back: duplicates get a suffix on the way in.
    const createdName =
      useSimulationStore.getState().plans.find((plan) => plan.id === newPlanId)?.name ?? name
    showActionToast({
      testId: 'plan-created-toast',
      replaceId: 'plan-created',
      message: tToast('planCreatedFrom', { name: createdName, source: sourceName }),
      actions: [
        {
          label: tToast('switchToPlan'),
          tone: 'primary',
          testId: 'plan-created-toast-switch',
          onClick: (dismiss) => {
            switchPlan(newPlanId)
            dismiss()
          },
        },
        {
          label: tToast('compare'),
          testId: 'plan-created-toast-compare',
          onClick: (dismiss) => {
            dismiss()
            const state = useSimulationStore.getState()
            if (!state.plans.some((plan) => plan.id === newPlanId)) return
            const other = state.activePlanId === newPlanId ? sourceId : newPlanId
            setComparisonSelection(
              [state.activePlanId, other].filter(
                (id, index, list) =>
                  Boolean(id) &&
                  list.indexOf(id) === index &&
                  state.plans.some((plan) => plan.id === id)
              )
            )
            enterCompare(invoker?.isConnected ? invoker : null)
          },
        },
      ],
    })
    return undefined
  }

  return { activePlan, atPlanLimit, limitMessage, sourceName, saveScenario }
}
