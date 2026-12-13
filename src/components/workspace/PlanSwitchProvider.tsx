'use client'

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { PlanSwitchGuard } from '@/components/plans/PlanSwitchGuard'
import { useHasPendingItem } from '@/components/forms/fields/flowEditorGuard'
import { planDisplayName } from '@/lib/plans/planName'
import { useActivePlan, usePlans, useSimulationStore } from '@/lib/stores/simulationStore'
import { useCheckAssumptions } from '@/components/workspace/useCheckAssumptions'
import { useBudgetEditor } from './useBudgetEditor'

type Options = { after?: () => void; invoker?: HTMLElement | null }
type RequestSwitch = (id: string, options?: Options) => void
const PlanSwitchContext = createContext<RequestSwitch | null>(null)

export function usePlanSwitch() {
  const request = useContext(PlanSwitchContext)
  if (!request) throw new Error('usePlanSwitch needs a PlanSwitchProvider')
  return request
}

/** The menu, comparison and notifications can all activate a plan. A notice
 * may still be visible long after its source unmounted, so check the working
 * copy and any open item at the time of the request. */
export function PlanSwitchProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('plans')
  const active = useActivePlan()
  const plans = usePlans()
  const { commit } = useBudgetEditor()
  const { refused, check } = useCheckAssumptions()
  const hasPendingItem = useHasPendingItem()
  const [pending, setPending] = useState<(Options & { from: string; to: string }) | null>(null)
  if (pending && (active?.id !== pending.from || !plans.some((plan) => plan.id === pending.to))) {
    setPending(null)
  }

  const request = useCallback<RequestSwitch>(
    (id, options) => {
      const state = useSimulationStore.getState()
      if (!state.plans.some((plan) => plan.id === id)) return
      if (state.activePlanId !== id) {
        if (state.isDirty || hasPendingItem() || refused) {
          setPending({ from: state.activePlanId, to: id, ...options })
          return
        }
        state.setActivePlan(id)
      }
      options?.after?.()
    },
    [hasPendingItem, refused]
  )

  return (
    <PlanSwitchContext.Provider value={request}>
      {children}
      {pending && active && (
        <PlanSwitchGuard
          pendingPlanId={pending.to}
          activeName={planDisplayName(active, t)}
          beforeSave={() => check() && commit()}
          onDone={() => setPending(null)}
          onSwitched={pending.after}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (pending.after && useSimulationStore.getState().activePlanId === pending.to) return
            const caller = pending.invoker
            const target = caller?.isConnected
              ? caller
              : document.querySelector<HTMLElement>('[data-testid="plan-menu-trigger"]')
            target?.focus({ preventScroll: true })
          }}
        />
      )}
    </PlanSwitchContext.Provider>
  )
}
