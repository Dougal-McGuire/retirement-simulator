'use client'

import { useRef } from 'react'
import { useTranslations } from 'next-intl'
import { useActivePlan, usePlans, useSimulationStore } from '@/lib/stores/simulationStore'
import { planDisplayName } from '@/lib/plans/planName'
import { MAX_PLANS } from '@/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useCheckAssumptions } from '@/components/workspace/useCheckAssumptions'
import { useBudgetEditor } from '@/components/workspace/useBudgetEditor'
import type { RestoreRequest } from './planDeleteUndo'
import './plan-prompt.css'

/** Shown only if Undo would need the draft slot another plan is now using. */
export function RestorePlanDialog({
  request,
  close,
}: {
  request: RestoreRequest
  close: () => void
}) {
  const t = useTranslations('plans')
  const active = useActivePlan()
  const atLimit = usePlans().length >= MAX_PLANS
  const { commit } = useBudgetEditor()
  const { check } = useCheckAssumptions()
  const focus = useRef<'undo' | 'editor' | 'plan'>('undo')
  const cancel = () => {
    close()
    request.cancel()
  }
  const confirm = () => {
    const current = useSimulationStore.getState()
    if (current.activePlanId !== request.activeId || current.plans.length >= MAX_PLANS)
      return cancel()
    if (!check() || !commit()) {
      focus.current = 'editor'
      cancel()
      return
    }
    useSimulationStore.getState().savePlanDraft()
    focus.current = 'plan'
    close()
    request.resume()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) cancel()
      }}
    >
      <DialogContent
        className="plan-prompt bg-card"
        data-testid="restore-plan-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (focus.current === 'editor') return
          const id = focus.current === 'undo' ? 'plan-deleted-toast-undo' : 'plan-menu-trigger'
          document
            .querySelector<HTMLElement>(`[data-testid="${id}"]`)
            ?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('dialogs.restore.title')}</DialogTitle>
          <DialogDescription>
            {t('dialogs.restore.description', {
              active: active ? planDisplayName(active, t) : t('label'),
              name: request.name,
            })}
          </DialogDescription>
        </DialogHeader>
        {atLimit && <p role="alert">{t('switcher.limit', { max: MAX_PLANS })}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={cancel}>
            {t('actions.cancel')}
          </Button>
          <Button
            type="button"
            data-testid="restore-plan-confirm"
            disabled={atLimit}
            onClick={confirm}
          >
            {t('dialogs.restore.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
