'use client'

import { useRef, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { MAX_PLANS } from '@/types'
import { usePlans } from '@/lib/stores/simulationStore'
import { useSetComparisonSelection } from '@/lib/stores/comparisonStore'
import { clearPlanConfirmations } from '@/components/plans/planFeedback'
import { PlanSwitcher } from '@/components/plans/PlanSwitcher'
import { DialogNotices } from '@/components/ui/toast'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useWorkspace } from './WorkspaceProvider'
import './plan-manager.css'

/** One scrollable plan list. Keep the title, close and Undo within reach. */
export function PlanManagerDialog({
  open,
  onOpenChange,
  returnFocusRef,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusRef: RefObject<HTMLElement | null>
}) {
  const t = useTranslations('workspace.planManager')
  const count = usePlans().length
  const tp = useTranslations('plans.switcher')
  const select = useRef<HTMLButtonElement>(null)
  const comparing = useRef(false)
  const setComparisonSelection = useSetComparisonSelection()
  const { enterCompare } = useWorkspace()
  const compare = (activeId: string, otherId: string) => {
    clearPlanConfirmations()
    comparing.current = true
    onOpenChange(false)
    setComparisonSelection([activeId, otherId])
    enterCompare(returnFocusRef.current)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="plan-manager bg-card"
        data-testid="plan-manager"
        onOpenAutoFocus={(event) => {
          comparing.current = false
          if (!select.current) return
          event.preventDefault()
          select.current.focus({ preventScroll: true })
        }}
        onEscapeKeyDown={(event) => {
          // A rename consumes the first Escape even if focus is on one of
          // its buttons. A second Escape can then close the manager.
          const cancel = (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(
            '[data-plan-cancel-rename]'
          )
          if (!cancel) return
          event.preventDefault()
          cancel.click()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (!comparing.current) returnFocusRef.current?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <span>{tp('count', { count, max: MAX_PLANS })}</span>
          <DialogDescription className="sr-only">{t('description')}</DialogDescription>
        </DialogHeader>
        <PlanSwitcher selectRef={select} onCompare={compare} />
        <DialogNotices label={t('notices')} returnFocusRef={select} />
      </DialogContent>
    </Dialog>
  )
}
