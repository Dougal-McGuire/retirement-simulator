'use client'

import './plan-prompt.css'
import { useContext, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { FlowPendingContext } from '@/components/forms/fields/flowEditorGuard'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { showPlanStatus } from '@/components/plans/planFeedback'
import { planDisplayName } from '@/lib/plans/planName'
import { usePlans, useSavePlanDraft, useSetActivePlan } from '@/lib/stores/simulationStore'

/**
 * Asks before switching away from a plan with unsaved edits — the working copy
 * is the only place those edits exist. Shared by the header plan menu, the
 * plan manager and the landing page's example button, so every path offers the
 * same three choices.
 */
export function PlanSwitchGuard({
  pendingPlanId,
  beforeSave,
  activeName,
  onDone,
  onSwitched,
  onCloseAutoFocus,
}: {
  pendingPlanId: string | null
  /** Include an open item. Validation can cancel the switch. */
  beforeSave?: () => boolean
  activeName: string
  /** The dialog is closing, whatever the choice was. */
  onDone: () => void
  /** The switch happened (saved or discarded) — not called on cancel. */
  onSwitched?: (planId: string) => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  const t = useTranslations('plans')
  const returnToItem = useRef(false)
  const pendingItem = useContext(FlowPendingContext)?.field
  const plans = usePlans()
  const setActivePlan = useSetActivePlan()
  const savePlanDraft = useSavePlanDraft()
  const pendingPlan = pendingPlanId ? plans.find((plan) => plan.id === pendingPlanId) : undefined

  const switchTo = (save: boolean) => {
    const target = pendingPlanId
    if (save) {
      if (beforeSave && !beforeSave()) {
        returnToItem.current = true
        onDone()
        return
      }
      savePlanDraft()
      showPlanStatus(t('dirty.savedToast', { name: activeName }))
    }
    onDone()
    if (!target) return
    setActivePlan(target)
    onSwitched?.(target)
  }

  return (
    <Dialog open={pendingPlanId !== null} onOpenChange={(open) => !open && onDone()}>
      <DialogContent
        className="plan-switch-guard bg-card max-h-[calc(100dvh-24px)] overflow-y-auto [--ui-control-height:44px] sm:max-w-[32rem]"
        showCloseButton={false}
        data-testid="plan-switch-guard"
        onCloseAutoFocus={(event) => {
          // A failed save already opened the editor at the invalid field.
          // Returning to the menu here would take focus away from it.
          if (returnToItem.current) {
            returnToItem.current = false
            event.preventDefault()
            return
          }
          onCloseAutoFocus?.(event)
        }}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="leading-snug">{t('switchGuard.title')}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {t('switchGuard.description', {
              name: activeName,
              target: pendingPlan ? planDisplayName(pendingPlan, t) : '',
            })}
            {pendingItem && <span className="mt-2 block">{t('switchGuard.item')}</span>}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:flex-wrap">
          <Button variant="outline" size="sm" onClick={onDone}>
            {t('switchGuard.cancel')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            data-testid="plan-switch-discard"
            onClick={() => switchTo(false)}
          >
            {t('switchGuard.discard')}
          </Button>
          <Button size="sm" data-testid="plan-switch-save" onClick={() => switchTo(true)}>
            {t('switchGuard.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
