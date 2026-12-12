import { isPristineStoreState } from '@/lib/stores/authMigration'
import { useSimulationStore } from '@/lib/stores/simulationStore'

/** The untouched starter plan. Looking at results doesn't change this. */
export function useExamplePlan() {
  return useSimulationStore(isPristineStoreState)
}
