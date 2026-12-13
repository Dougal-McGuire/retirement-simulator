'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslations } from 'next-intl'
import type { Plan, SimulationParams } from '@/types'
import { useHasPendingItem } from '@/components/forms/fields/flowEditorGuard'
import { deletePlanWithUndo, type RestoreRequest } from '@/components/plans/planDeleteUndo'
import { RestorePlanDialog } from '@/components/plans/RestorePlanDialog'
import { useSimulationStore, useActivePlanId } from '@/lib/stores/simulationStore'
import { recoverDraft, type RecoveryConflict } from '@/lib/simulation/draftRecovery'
import { useBudgetEditor } from './useBudgetEditor'
import { lazyComponent } from '@/components/lazy/lazyComponent'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { showActionToast, forgetActionToast } from '@/components/ui/action-toast'
import { toast } from '@/components/ui/toast'

const RecoverDraftDialog = lazyComponent(() =>
  import('./RecoverDraftDialog').then((module) => module.RecoverDraftDialog)
)

type Notice = {
  testId: string
  message: ReactNode
  undoTestId?: string
  undoLabel?: string
  confirmation?: string
  inDialog?: boolean
  inInputs?: boolean
}

type Undoable = (notice: Notice, action: () => void) => void
type PlanActions = { run: Undoable; remove: (plan: Plan) => void }
const UndoContext = createContext<PlanActions | null>(null)

function usePlanActions() {
  const actions = useContext(UndoContext)
  if (!actions) throw new Error('Plan actions require PlanUndoProvider')
  return actions
}

export function usePlanUndo(): Undoable {
  return usePlanActions().run
}

export function useDeletePlanWithUndo() {
  return usePlanActions().remove
}

type Decision = {
  planId: string
  automatic: SimulationParams
  current: SimulationParams
  earlier: SimulationParams
  conflicts: RecoveryConflict[]
  apply: (choices: ReadonlySet<string>) => void
  cancel: () => void
}

function removeNotice(id: string) {
  forgetActionToast(id)
  toast.remove(id)
}

function refocus(testId: string) {
  requestAnimationFrame(() => {
    const target = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
    const fallback = document.querySelector<HTMLElement>('[data-testid="plan-menu-trigger"]')
    const stop = target?.getClientRects().length ? target : fallback
    stop?.focus({ preventScroll: true })
  })
}

/** These actions can be undone long after the component that offered them
 * has unmounted. Keep the decision with the workspace, scoped to one plan. */
export function PlanUndoProvider({ children }: { children: ReactNode }) {
  const activePlanId = useActivePlanId()
  const { commit } = useBudgetEditor()
  const t = useTranslations('plans.actions')
  const notices = useRef(new Map<string, string>())
  const tp = useTranslations('plans')
  const hasPendingItem = useHasPendingItem()
  const [restore, setRestore] = useState<RestoreRequest | null>(null)
  const [decision, setDecision] = useState<Decision | null>(null)
  if (decision && decision.planId !== activePlanId) setDecision(null)

  useEffect(() => {
    const active = notices.current
    return () => {
      for (const id of active.values()) removeNotice(id)
      active.clear()
    }
  }, [activePlanId])

  const run = useCallback<Undoable>(
    (notice, action) => {
      const { params: before, activePlanId: planId } = useSimulationStore.getState()
      action()
      const { params: after } = useSimulationStore.getState()
      const { testId, undoTestId = `${testId}-undo` } = notice
      const present = () => {
        if (useSimulationStore.getState().activePlanId !== planId) return
        const old = notices.current.get(testId)
        if (old) removeNotice(old)
        const id = showActionToast({
          testId,
          message: notice.message,
          inDialog: notice.inDialog,
          inInputs: notice.inInputs,
          undo: {
            label: notice.undoLabel ?? t('undo'),
            testId: undoTestId,
            run: () => {
              if (notices.current.get(testId) !== id) return
              notices.current.delete(testId)
              toast.remove(id)
              // An item entered after the action is a newer edit too. Keep
              // Undo available if the reader needs to correct it first.
              if (!commit()) return present()
              recover()
            },
          },
        })
        notices.current.set(testId, id)
      }

      function recover(reviewed?: SimulationParams, choices?: ReadonlySet<string>) {
        const state = useSimulationStore.getState()
        setDecision(null)
        if (state.activePlanId !== planId) return
        const current = state.params
        // A late cloud update or a modal shortcut must not apply a choice to
        // different numbers than the ones shown in the dialog.
        const confirmed = reviewed === current
        const result = recoverDraft(after, before, current, confirmed ? choices : undefined)
        if (result.conflicts.length && !confirmed) {
          setDecision({
            planId,
            current,
            automatic: result.params,
            earlier: before,
            conflicts: result.conflicts,
            apply: (selection) => recover(current, selection),
            cancel: () => {
              setDecision(null)
              present()
              refocus(undoTestId)
            },
          })
          return
        }
        if (result.params !== current) {
          state.updateParams(result.params)
          if (notice.confirmation && !reviewed) toast.success(notice.confirmation)
        }
        if (reviewed || document.activeElement?.closest('[data-rht-toaster]'))
          refocus('command-save')
      }
      present()
    },
    [t, commit]
  )

  // The delete notice outlives the menu and the plan manager. It can also
  // be used after the reader has begun a second draft in another plan.
  const actions = useMemo<PlanActions>(
    () => ({
      run,
      remove: (plan) => {
        deletePlanWithUndo(plan, tp, hasPendingItem, setRestore)
      },
    }),
    [run, tp, hasPendingItem]
  )

  return (
    <UndoContext.Provider value={actions}>
      {children}
      {restore && <RestorePlanDialog request={restore} close={() => setRestore(null)} />}
      {decision && decision.planId === activePlanId && (
        <SectionBoundary name="recover-draft" variant="floating" onDismiss={decision.cancel}>
          <RecoverDraftDialog {...decision} />
        </SectionBoundary>
      )}
    </UndoContext.Provider>
  )
}
