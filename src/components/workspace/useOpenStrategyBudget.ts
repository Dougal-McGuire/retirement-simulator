'use client'

import { useSimulationStore } from '@/lib/stores/simulationStore'
import { useWorkspace } from './WorkspaceProvider'
import { initialStrategyView, useWorkspaceUiStore } from './useWorkspaceUiStore'

/** One destination for the two spending questions. The test stays local to
 * its plan. Returning to it must also keep unsubmitted text in the field. */
export function useOpenStrategyBudget() {
  const { scrollToSection } = useWorkspace()
  return () => {
    const { activePlanId: planId } = useSimulationStore.getState()
    if (!planId) return
    useWorkspaceUiStore.setState(({ strategyView }) => ({
      withdrawalTab: 'compare',
      strategyView: {
        ...(strategyView?.planId === planId ? strategyView : initialStrategyView),
        planId,
        budgetView: true,
      },
    }))
    scrollToSection('withdrawal', { fieldId: 'strategy-budget-target' })
  }
}
