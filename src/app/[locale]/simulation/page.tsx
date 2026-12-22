'use client'

import { memo, useEffect, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { planDisplayName } from '@/lib/plans/planName'
import {
  DeferredResultsScope,
  useActivePlan,
  useSimulationLoading,
  useSimulationStore,
} from '@/lib/stores/simulationStore'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { StorageNotice } from '@/components/errors/StorageNotice'
import { lazyComponent } from '@/components/lazy/lazyComponent'
import { isUsableResults } from '@/lib/results/usableResults'
import { hardenPersistence } from '@/lib/storage/hardenPersistence'
import { ResultAnnouncer } from '@/components/workspace/ResultAnnouncer'
import { MethodologyDialog } from '@/components/workspace/MethodologyDialog'
import { EditPanel } from '@/components/workspace/edit/EditPanel'
import { AssumptionChecksProvider } from '@/components/workspace/levers/useAssumptionChecks'
import { DraftReviewProvider } from '@/components/workspace/DraftReviewProvider'
import { PlanUndoProvider } from '@/components/workspace/PlanUndo'
import { PlanSwitchProvider } from '@/components/workspace/PlanSwitchProvider'
import { SavedPlanResultsProvider } from '@/components/workspace/useSavedPlanResults'
import { ResultBar } from '@/components/workspace/ResultBar'
import { useTimelineField } from '@/components/workspace/useCheckAssumptions'
import { TimelineHold } from '@/components/workspace/TimelineHold'
import { WorkspaceSection } from '@/components/workspace/sections/WorkspaceSection'
import { ResultDock } from '@/components/workspace/ResultDock'
import { ModeBar, SectionAnchors } from '@/components/workspace/SectionIndex'
import { MAX_PLANS } from '@/types'
import { useRunStatus, selectProjectionIssue } from '@/components/workspace/useRunStatus'
import {
  useActiveSection,
  useColumnOpen,
  useWorkspaceUiStore,
} from '@/components/workspace/useWorkspaceUiStore'
import type { WorkspaceSectionId } from '@/components/workspace/workspaceNav'
import {
  WorkspaceProvider,
  useWorkspace,
  useWorkspaceInternals,
} from '@/components/workspace/WorkspaceProvider'
import { CashflowSection } from '@/components/workspace/sections/CashflowSection'
import { LeversSection } from '@/components/workspace/sections/LeversSection'
import { ResultHead } from '@/components/workspace/sections/ResultHead'
import { WithdrawalSection } from '@/components/workspace/sections/WithdrawalSection'
import './workspace.css'
import './ws-page.css'
import './ws-frame.css'

// Before any component can set state: a full quota must not throw out of a
// store update (see `hardenPersistence`).
hardenPersistence()

// Client-only and retryable: a chunk that does not arrive shows the compare
// boundary's inline message instead of the app's error page.
const CompareView = lazyComponent(() =>
  import('@/components/simulation-compact/CompareView').then((module) => module.CompareView)
)

function PausedSection() {
  const t = useTranslations('workspace')
  const active = useActiveSection()
  return (
    <div className="ws-sections" data-section={active}>
      <SectionAnchors />
      <WorkspaceSection id={active} title={t(`sections.${active}.title`)}>
        <TimelineHold />
      </WorkspaceSection>
    </div>
  )
}

/** The canvas, top to bottom: the result head, then the three sections under it. */
const SECTIONS = [
  { id: 'result', Section: ResultHead },
  { id: 'cashflow', Section: CashflowSection },
  { id: 'withdrawal', Section: WithdrawalSection },
  { id: 'levers', Section: LeversSection },
] as const

/**
 * The four canvas views, switched from the top tab bar. Only the active view
 * is shown; inactive tabs mount on first visit and stay mounted (hidden) so
 * charts, comparisons and age tables keep their state when switching back.
 */
const WorkspaceSections = memo(function WorkspaceSections({ hidden }: { hidden: boolean }) {
  const t = useTranslations('workspace')
  const activeSection = useActiveSection()
  const [visited, setVisited] = useState<readonly WorkspaceSectionId[]>(['result'])
  if (!visited.includes(activeSection)) {
    setVisited([...visited, activeSection])
  }
  return (
    <div className="ws-sections" data-section={activeSection} hidden={hidden}>
      <SectionAnchors />
      {/* The sections read a deferred copy of the results: when a run lands,
          the head's figures and the dock (which read the store) commit first
          and the charts follow in an interruptible render. Each section fails
          on its own: the rest keeps working. */}
      <DeferredResultsScope>
        {SECTIONS.map(({ id, Section }) => {
          if (!visited.includes(id)) return null
          return (
            <div key={id} className="ws-section-pane" hidden={activeSection !== id}>
              <SectionBoundary
                name={`section-${id}`}
                section={{ id, title: t(`sections.${id}.title`) }}
              >
                <Section />
              </SectionBoundary>
            </div>
          )
        })}
      </DeferredResultsScope>
      <footer className="ws-footer">
        <span>{t('footer')}</span>{' '}
        <MethodologyDialog triggerClassName="ws-link-button" testId="footer-methodology-trigger" />
      </footer>
    </div>
  )
})

function WorkspaceError() {
  const issue = useSimulationStore(selectProjectionIssue)
  const limit = useSimulationStore((state) => state.error === 'planLimitReached')
  const tp = useTranslations('plans.switcher')
  const tc = useTranslations('simulationCompact')
  const run = useSimulationStore((state) => state.runSimulation)
  // Missing and stale results have their own recovery on the active surface.
  if (issue) return null
  if (limit)
    return (
      <div role="alert" className="workspace-error">
        {tp('limit', { max: MAX_PLANS })}
      </div>
    )
  return (
    <div role="alert" className="workspace-error">
      {tc('error')}{' '}
      <button type="button" className="workspace-button" onClick={() => run()}>
        {tc('retry')}
      </button>
    </div>
  )
}

/**
 * `<main>` — the result canvas — and its run-state attributes. Only this
 * element re-renders when a run starts, lands or stops holding "running":
 * the sections arrive as `children` created by the page, which does not
 * re-render for runs, so React skips them here (render isolation).
 */
function WorkspaceMain({ inert, children }: { inert: boolean; children: ReactNode }) {
  const loading = useSimulationLoading()
  const { status } = useRunStatus()
  return (
    <main
      id="main-content"
      className="ws-main"
      data-run-status={status}
      aria-busy={loading}
      inert={inert}
    >
      {children}
    </main>
  )
}

/**
 * The page's root element. Its attributes follow the column's fold state,
 * which lives in the UI store: only this wrapper re-renders when the drawer
 * folds or the phone changes mode — the bar, canvas and column arrive as
 * `children` and are skipped.
 */
function WorkspaceFrame({ children }: { children: ReactNode }) {
  const { mode, panelMode } = useWorkspace()
  const { pageRef } = useWorkspaceInternals()
  const columnOpen = useColumnOpen()
  return (
    <div
      ref={pageRef}
      className="ws-page"
      data-mode={mode}
      data-panel-mode={panelMode}
      data-column={columnOpen === null ? undefined : columnOpen ? 'open' : 'closed'}
    >
      {children}
    </div>
  )
}

/** The canvas, inert while the phone shows "Eingaben" in its place. */
function WorkspaceCanvas({ children }: { children: ReactNode }) {
  const { panelMode } = useWorkspace()
  const columnOpen = useColumnOpen()
  return (
    <WorkspaceMain inert={panelMode === 'sheet' && columnOpen === true}>{children}</WorkspaceMain>
  )
}

/**
 * The one-page workspace, built so that the result is always in view:
 *
 * - a slim bar (plan, draft state, save; € switch, PDF, Menü);
 * - the result canvas, which scrolls with the page — the head (figures, the
 *   fan chart with the saved plan as a ghost, the changes) and under it
 *   Geldfluss, Entnahme and Wirkung;
 * - the dock, the head's collapsed form, pinned under the bar once the
 *   head's chart has scrolled away (always, below 1180 px);
 * - the control column with every input exactly once: a foldable pane from
 *   1180 px, a drawer at 761–1179, the mode "Eingaben" on phones.
 *
 * Plan comparison is a mode of the same page: CompareView takes the canvas
 * and the column gives way.
 */
function WorkspacePage() {
  const t = useTranslations('workspace')
  const tp = useTranslations('plans')
  // Nothing here may subscribe to run state or results: a re-render of the
  // page is a re-render of every section, the column and the bar.
  const error = useSimulationStore((state) => state.error)
  const run = useSimulationStore((state) => state.runSimulation)
  const activePlan = useActivePlan()
  const blocked = Boolean(useTimelineField())
  const { mode, exitCompare, panelMode, scrollToSection, setColumnOpen } = useWorkspace()

  useEffect(() => {
    const initialize = () => {
      const state = useSimulationStore.getState()
      if (isUsableResults(state.results) && state.results.cashFlowMeans) return
      // Persisted results are rehydrated unvalidated: a payload that cannot
      // be drawn is dropped (it would otherwise come back on every reload)
      // and replaced by a fresh run.
      if (state.results) state.clearResults()
      if (!state.isLoading) state.runSimulation()
    }
    // Without usable web storage the persist middleware is not installed
    // (`persist` is undefined) and the store starts in memory, hydrated.
    const persist = useSimulationStore.persist
    if (persist?.hasHydrated() ?? true) {
      initialize()
      return undefined
    }
    return persist.onFinishHydration(initialize)
  }, [])

  // `R` recalculates, except while typing or inside a dialog. F6 moves
  // between the canvas and the control column (keyboard order: bar, head,
  // canvas, column — F6 is the shortcut across).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('[role="dialog"], [role="alertdialog"], dialog[open]')) return
      if (event.key === 'F6') {
        if (mode === 'compare') return
        event.preventDefault()
        const { activeSection, columnOpen } = useWorkspaceUiStore.getState()
        if (target?.closest('#edit-panel') || (panelMode === 'sheet' && columnOpen)) {
          scrollToSection(activeSection, { focus: true })
        } else if (!columnOpen) {
          setColumnOpen(true, { focus: true })
        } else {
          document.getElementById('edit-panel-title')?.focus({ preventScroll: true })
        }
        return
      }
      if (!['r', 'R'].includes(event.key)) return
      if (target?.closest('input, select, textarea') || target?.isContentEditable) return
      run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [run, mode, panelMode, scrollToSection, setColumnOpen])

  const plan = activePlan ? planDisplayName(activePlan, tp) : t('brand')
  return (
    <WorkspaceFrame>
      <ResultBar />
      <ResultDock />
      <WorkspaceCanvas>
        <div className="ws-scroll-sentinel" data-scroll-sentinel aria-hidden="true" />
        <h1 className="sr-only">{t('pageTitle', { plan })}</h1>
        <StorageNotice className="ws-storage-notice" />
        {error && <WorkspaceError />}
        {blocked ? <PausedSection /> : <WorkspaceSections hidden={mode === 'compare'} />}
        {!blocked && mode === 'compare' && (
          <SectionBoundary name="compare">
            <CompareView
              onExit={() => exitCompare()}
              onOpenPlanEditor={() => exitCompare({ column: true })}
            />
          </SectionBoundary>
        )}
      </WorkspaceCanvas>
      <EditPanel />
      <ModeBar />
      {/* The one live region for results; outside everything that can go inert. */}
      {!blocked && <ResultAnnouncer />}
    </WorkspaceFrame>
  )
}

export default function SimulationPage() {
  return (
    <div className="ws-viewport">
      <WorkspaceProvider>
        <PlanSwitchProvider>
          <PlanUndoProvider>
            <SavedPlanResultsProvider>
              <AssumptionChecksProvider>
                <DraftReviewProvider>
                  <WorkspacePage />
                </DraftReviewProvider>
              </AssumptionChecksProvider>
            </SavedPlanResultsProvider>
          </PlanUndoProvider>
        </PlanSwitchProvider>
      </WorkspaceProvider>
    </div>
  )
}
