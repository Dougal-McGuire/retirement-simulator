'use client'

import { useRef, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import type { CashFlow } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { lowerRecurringExpense } from '@/lib/simulation/planInsights'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { useBudgetEditor } from '../useBudgetEditor'
import { useWorkspace } from '../WorkspaceProvider'
import { revealWorkspaceRegion } from '../workspaceNav'

export interface PendingSpending {
  name: string
  flow: CashFlow
  planId: string
  source: HTMLButtonElement
}

/** A form may contain a new amount, different dates or a different type of
 * payment. Commit the whole item before calculating the cut on the live plan.
 * This makes the item's new value the one that Undo brings back. */
export function SpendingPendingDialog({
  request,
  purpose = 'cut',
  close,
  apply,
  heading,
}: {
  request: PendingSpending
  purpose?: 'cut' | 'trial'
  close: () => void
  apply: () => void
  heading: RefObject<HTMLHeadingElement | null>
}) {
  const t = useTranslations('workspace.levers.pending')
  const frequency = useTranslations('setup.cashFlows.frequency')
  const money = useMoney()
  const trial = purpose === 'trial'
  const title = t(trial ? 'includeTitle' : 'title')
  const before = request.flow.amount
  const after = trial ? before : lowerRecurringExpense(request.flow).amount
  const { field, commit } = useBudgetEditor()
  const { openEditor } = useWorkspace()
  const destination = useRef<'source' | 'item' | 'heading' | 'trial'>('source')
  const samePlan = () => useSimulationStore.getState().activePlanId === request.planId

  function finish() {
    close()
    if (!samePlan()) return
    if (!commit()) {
      destination.current = 'item'
      return
    }
    destination.current = trial ? 'trial' : 'heading'
    apply()
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        data-testid="spending-pending"
        className="ws-spending-choice max-h-[calc(100dvh-24px)] grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] [--ui-control-height:44px] sm:max-w-[33rem]"
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (destination.current === 'item' || destination.current === 'trial' || !samePlan())
            return
          const target =
            destination.current === 'source' &&
            request.source.isConnected &&
            !request.source.closest('[inert]')
              ? request.source
              : heading.current
          if (target) {
            target.focus({ preventScroll: true })
            revealWorkspaceRegion(target)
          }
        }}
      >
        <DialogHeader
          className="min-h-0 overflow-y-auto text-left"
          role="region"
          aria-label={title}
          tabIndex={0}
        >
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            <span className="mb-2 block border-s-2 border-primary bg-muted px-3 py-2 text-foreground">
              <span className="flex flex-wrap gap-x-2 tabular-nums">
                <span>{frequency(request.flow.frequency)}</span>
                <span className="font-semibold">
                  {trial
                    ? money.full(before)
                    : after !== before
                      ? t('payment', { before: money.full(before), after: money.full(after) })
                      : t('unchanged', { amount: money.full(before) })}
                </span>
              </span>
              <strong className="block font-medium">{request.name}</strong>
            </span>
            {t(trial ? 'includeInfo' : 'description')}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col min-[420px]:flex-row min-[420px]:flex-wrap min-[420px]:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              close()
              if (field && samePlan()) {
                destination.current = 'item'
                openEditor({ panel: 'flows', fieldId: field }, request.source)
              }
            }}
          >
            {t('edit')}
          </Button>
          <Button type="button" onClick={finish}>
            {t(trial ? 'include' : 'confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
