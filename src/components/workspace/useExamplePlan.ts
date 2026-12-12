import { useContext } from 'react'
import { FlowPendingContext } from '@/components/forms/fields/flowEditorGuard'
import { isPristineStoreState } from '@/lib/stores/authMigration'
import { useSimulationStore } from '@/lib/stores/simulationStore'

/** The untouched starter plan. Looking at results doesn't change this. */
export function useExamplePlan() {
  const pending = useContext(FlowPendingContext)
  return useSimulationStore(isPristineStoreState) && !pending?.field
}
