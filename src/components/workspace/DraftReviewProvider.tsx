'use client'

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { useBudgetEditor } from './useBudgetEditor'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { FlowGuardContext, leaveFlowEditor } from '@/components/forms/fields/flowEditorGuard'
import { lazyComponent, preloadOnIntent } from '@/components/lazy/lazyComponent'
import { useActivePlanId, usePlanIsDirty, useSimulationStore } from '@/lib/stores/simulationStore'

const DraftReview = lazyComponent(() =>
  import('./DraftReview').then((module) => module.DraftReview)
)

const CoverageDetails = lazyComponent(() =>
  import('./CoverageDetails').then((module) => module.CoverageDetails)
)
export const coverageIntent = preloadOnIntent(CoverageDetails.preload)

const ResultBudgetDetails = lazyComponent(() =>
  import('./ResultBudgetDetails').then((module) => module.ResultBudgetDetails)
)
export const budgetIntent = preloadOnIntent(ResultBudgetDetails.preload)

const OutcomeDetails = lazyComponent(() =>
  import('./OutcomeDetails').then((module) => module.OutcomeDetails)
)
export const outcomeIntent = preloadOnIntent(OutcomeDetails.preload)
export const reviewIntent = preloadOnIntent(DraftReview.preload)

interface Request {
  source: HTMLButtonElement | null
  selected?: string
  view: 'outcome' | 'changes' | 'coverage' | 'budget'
  planId: string
}

const requiresDraft = (view: Request['view']) => view === 'outcome' || view === 'changes'

type OpenReview = (
  source: HTMLButtonElement | null,
  selected?: string,
  view?: Request['view']
) => void
const ReviewContext = createContext<{
  open: OpenReview
  visible: boolean
  pending: boolean
  keepAmountFocus: ReturnType<typeof useBudgetEditor>['keepAmountFocus']
} | null>(null)

export function useDraftReview() {
  const review = useContext(ReviewContext)
  if (!review) throw new Error('Review actions require a DraftReviewProvider')
  return review
}

/** The bar, the changes menu and an item that needs a related change
 * all open the same review. Never carry a selection into another plan. */
export function DraftReviewProvider({ children }: { children: ReactNode }) {
  const budget = useContext(FlowGuardContext)
  const { field, commitAmount, keepAmountFocus } = useBudgetEditor()
  const activeId = useActivePlanId()
  const dirty = usePlanIsDirty()
  const [request, setRequest] = useState<Request | null>(null)
  if (request && ((!dirty && requiresDraft(request.view)) || request.planId !== activeId))
    setRequest(null)
  const open = useCallback<OpenReview>(
    (source, selected, view = 'changes') => {
      const planId = useSimulationStore.getState().activePlanId
      if (!planId || !commitAmount()) return
      leaveFlowEditor(budget, () => {
        const current = useSimulationStore.getState()
        if ((current.isDirty || !requiresDraft(view)) && current.activePlanId === planId) {
          setRequest({ source, selected, planId, view })
        }
      })
    },
    [budget, commitAmount]
  )
  const close = () => setRequest(null)
  return (
    <ReviewContext.Provider
      value={{
        open,
        visible: request !== null && requiresDraft(request.view),
        pending: !!field,
        keepAmountFocus,
      }}
    >
      {children}
      {request && (
        <SectionBoundary name="draft-review" variant="floating" onDismiss={close}>
          {request.view === 'budget' ? (
            <ResultBudgetDetails trigger={request.source} close={close} />
          ) : request.view === 'coverage' ? (
            <CoverageDetails trigger={request.source} close={close} />
          ) : request.view === 'outcome' ? (
            <OutcomeDetails
              trigger={request.source}
              close={close}
              review={() => setRequest({ ...request, view: 'changes' })}
            />
          ) : (
            <DraftReview
              trigger={request.source}
              initialSelection={request.selected}
              close={close}
            />
          )}
        </SectionBoundary>
      )}
    </ReviewContext.Provider>
  )
}
