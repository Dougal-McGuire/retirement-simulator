'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { DEFAULT_PARAMS } from '@/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import '@/components/plans/plan-prompt.css'
import { usePlanUndo } from '@/components/workspace/PlanUndo'
import { useCheckAssumptions } from '@/components/workspace/useCheckAssumptions'
import { useBudgetEditor } from '../useBudgetEditor'
import { planDisplayName } from '@/lib/plans/planName'
import { useActivePlan, useSimulationStore, useUpdateParams } from '@/lib/stores/simulationStore'

/**
 * The reset in the column footer writes the working copy only.
 */
export function ResetToDefaults() {
  const t = useTranslations('planEditor')
  const tPlans = useTranslations('plans')
  const updateParams = useUpdateParams()
  const runWithUndo = usePlanUndo()
  const { commit } = useBudgetEditor()
  const { cancelRejected } = useCheckAssumptions()
  const activePlan = useActivePlan()
  const [resetOpen, setResetOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const invalid = useRef(false)
  const planName = activePlan ? planDisplayName(activePlan, tPlans) : ''

  const handleReset = () => {
    setResetOpen(false)
    if (!commit()) {
      invalid.current = true
      return
    }
    // Read at click time: subscribing to the params would re-render this
    // button on every keystroke anywhere on the page.
    const { oneOffIncomeTiming } = useSimulationStore.getState().params
    cancelRejected()
    runWithUndo(
      {
        testId: 'plan-reset-toast',
        message: t('reset.done', { name: planName }),
        confirmation: t('reset.undone'),
      },
      () => updateParams({ ...DEFAULT_PARAMS, oneOffIncomeTiming })
    )
  }

  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="ws-reset-button"
        data-testid="plan-editor-reset"
        onClick={() => setResetOpen(true)}
      >
        {t('reset.trigger')}
      </button>
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent
          className="plan-prompt bg-card"
          data-testid="plan-reset-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (!invalid.current) trigger.current?.focus({ preventScroll: true })
            invalid.current = false
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('reset.title')}</DialogTitle>
            <DialogDescription>{t('reset.description', { name: planName })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setResetOpen(false)}>
              {tPlans('actions.cancel')}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              data-testid="plan-reset-confirm"
              onClick={handleReset}
            >
              {t('reset.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
