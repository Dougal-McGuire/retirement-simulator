'use client'

import { useMemo, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { StrategyBreakdown } from '@/components/plans/StrategyBreakdown'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from '@/components/ui/dialog'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'
import { summarizeComparison } from '@/lib/simulation/strategyComparison'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { selectProjectionIssue, selectResultsStale } from './useRunStatus'
import { useUsableStoreResults } from './useUsableResults'
import { useYearSelection } from './YearStepper'
import { useOpenStrategyBudget } from './useOpenStrategyBudget'
import { revealWorkspaceRegion } from './workspaceNav'

/** Only inspect the active rule. The comparison can be capped at fewer
 * paths or test a different amount, so keep its draft and selection intact. */
export function ResultBudgetDetails({
  trigger,
  close,
}: {
  trigger: HTMLButtonElement | null
  close: () => void
}) {
  const results = useUsableStoreResults()
  const stale = useSimulationStore(selectResultsStale)
  const problem = useSimulationStore(selectProjectionIssue)
  const run = useSimulationStore((state) => state.runSimulation)
  const review = useTranslations('workspace.review')
  const outcome = useTranslations('workspace.outcome')
  const t = useTranslations('workspace.budgetResult')
  const { selection } = useYearSelection()
  const editBudget = useOpenStrategyBudget()
  const title = useRef<HTMLHeadingElement>(null)
  const current = useMemo(() => {
    if (!results || problem || stale) return null
    const budget = reportedBudget(results)
    if (!budget) return null
    return { ...summarizeComparison(results), budget }
  }, [results, problem, stale])
  const restoreFocus = () => {
    // Rotation can move the same success rate from the headline to the
    // pinned result bar while the dialog is open.
    const source = trigger?.classList.contains('ws-figure-rate')
      ? document.querySelector<HTMLButtonElement>(
          'button.ws-figure-rate[data-testid="success-pill"]'
        )
      : trigger
    const element =
      source?.getClientRects().length && !source.closest('[inert]') && !source.disabled
        ? source
        : document.querySelector<HTMLElement>('[data-testid="plan-menu-trigger"]')
    const focused = document.activeElement
    if (!element || (focused && focused !== document.body && focused !== element)) return
    element.focus({ preventScroll: true })
    if (element === source && !element.closest('[data-sticky-chrome]'))
      revealWorkspaceRegion(element)
  }
  if (results && current) {
    const { params } = results
    const rule = params.withdrawalStrategy
    const chosen =
      selection === 'retirement' ? Math.max(params.currentAge, params.retirementAge) : selection
    return (
      <StrategyBreakdown
        initialAge={typeof chosen === 'number' && current.years.has(chosen) ? chosen : null}
        outcomes={{ [rule]: current }}
        request={{ rule, restoreFocus }}
        params={params}
        target={current.budget.target}
        standalone
        editing={false}
        editBudget={editBudget}
        close={close}
      />
    )
  }
  // Opening the details can first commit an inline expense and start a run.
  // Never present the previous amount under the updated assumptions.
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        className="rule-inspector budget-breakdown bg-card"
        data-report
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          title.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (!document.querySelector('[data-testid="strategy-breakdown"]')) restoreFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle tabIndex={-1} ref={title}>
            {t('budget')}
          </DialogTitle>
          <DialogDescription role="status">
            {problem
              ? outcome('interrupted')
              : stale || !results
                ? review('calculating')
                : t('missing')}
          </DialogDescription>
        </DialogHeader>
        <div />
        <DialogFooter>
          <button type="button" className="workspace-button" onClick={close}>
            {review('close')}
          </button>
          {problem && (
            <button
              type="button"
              className="workspace-button workspace-button-primary"
              onClick={() => {
                title.current?.focus({ preventScroll: true })
                void run()
              }}
            >
              {t('retry')}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
