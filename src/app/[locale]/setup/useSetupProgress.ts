'use client'

import { useEffect, useRef, useState } from 'react'
import { useAuthEnabled } from '@/components/auth/AuthProvider'
import { STEP_KEYS, parseSetupProgress, updateSetupProgress } from '@/lib/plans/setupProgress'
import { safeGetItem, safeSetItem, safeRemoveItem } from '@/lib/storage/safeStorage'
import { namespaceStorageKey, SETUP_PROGRESS_KEY } from '@/lib/stores/persistenceKey'
import { usePlanSyncStore } from '@/lib/stores/planSync'
import { useSimulationStore } from '@/lib/stores/simulationStore'

/** One bookmark per plan in the local workspace. The starter can have the
 * same plan ID in different accounts. Wait for the workspace switch before
 * restoring steps, and only write back once this plan has loaded. */
export function useSetupProgress(planId: string) {
  const enabled = useAuthEnabled()
  const ready = usePlanSyncStore((s) => s.namespaceReady)
  const account = usePlanSyncStore((s) => s.namespaceUserId)
  const key =
    enabled && !ready ? null : namespaceStorageKey(SETUP_PROGRESS_KEY, enabled ? account : null)
  const [restored, setRestored] = useState<{ key: string; planId: string } | null>(null)
  const progressLoaded = restored?.key === key && restored?.planId === planId
  const [currentStep, setCurrentStep] = useState(0)
  const [completed, setCompleted] = useState<number[]>([])
  const finished = useRef(false)

  useEffect(() => {
    if (!key || finished.current || planId !== useSimulationStore.getState().activePlanId) return
    const saved = parseSetupProgress(safeGetItem(key), STEP_KEYS.length, planId)
    setCurrentStep(saved?.currentStep ?? 0)
    setCompleted(saved?.completed ?? [])
    setRestored({ key, planId })
  }, [key, planId])

  useEffect(() => {
    if (!key || !progressLoaded || finished.current) return
    const { plans, activePlanId } = useSimulationStore.getState()
    if (planId !== activePlanId) return
    const raw = safeGetItem(key)
    const next = updateSetupProgress(raw, planId, { currentStep, completed }, plans)
    if (next !== null && raw !== next) safeSetItem(key, next)
  }, [key, planId, completed, currentStep, progressLoaded])

  function finishProgress() {
    finished.current = true
    // Saving as a copy can already have changed the active plan.
    // The setup we finished still belongs to the original.
    if (!key || !progressLoaded) return
    const next = updateSetupProgress(
      safeGetItem(key),
      planId,
      null,
      useSimulationStore.getState().plans
    )
    if (next === null) safeRemoveItem(key)
    else safeSetItem(key, next)
  }
  return { currentStep, setCurrentStep, completed, setCompleted, progressLoaded, finishProgress }
}
