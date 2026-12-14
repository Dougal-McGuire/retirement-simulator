'use client'

import { memo, useEffect } from 'react'
import { useMediaQuery } from '@/lib/hooks/useMediaQuery'
import { TimelineHold } from './TimelineHold'
import { useTimelineField } from './useCheckAssumptions'
import { FirstDrawLink } from './FirstDrawLink'
import { CoverageFigure } from './CoverageFigure'
import { useTranslations } from 'next-intl'
import { SetupLink } from './SetupLink'
import { ArrowRight } from 'lucide-react'
import { useExamplePlan } from './useExamplePlan'
import { MiniFanChart } from '@/components/simulation-compact/MiniFanChart'
import { useDisplayReal, useWelcomeDismissed } from '@/lib/stores/displayStore'
import { usePlanIsDirty, useSimulationStore } from '@/lib/stores/simulationStore'
import { ChangeMenu } from './ChangeChips'
import {
  EndDelta,
  EndFigure,
  RateDelta,
  RateFigure,
  ProjectionNotice,
  RunStatusFigure,
  useResultFigures,
  useRunStatus,
} from './ResultFigures'
import { useProjectionNotice } from './useRunStatus'
import { useSavedPlanResults } from './useSavedPlanResults'
import {
  useActiveSection,
  useColumnOpen,
  useDockPinned,
  useWorkspaceUiStore,
} from './useWorkspaceUiStore'
import { useWorkspace } from './WorkspaceProvider'

/** The bar's height: the head's chart counts as "in view" below it. */
const BAR_HEIGHT = 48

/**
 * Decides which form of the result area is in view. Below 1180 px (and in
 * compare mode, where the head gives way) the dock is always pinned. From
 * 1180 px one IntersectionObserver watches the head's chart: once less than
 * half of it is on screen under the bar, the dock takes over — no scroll
 * handler, no layout work while scrolling.
 */
function useDockPinning(blocked: boolean) {
  const { panelMode, mode } = useWorkspace()
  const activeSection = useActiveSection()
  useEffect(() => {
    const { setDockPinned } = useWorkspaceUiStore.getState()
    if (blocked || panelMode !== 'docked' || mode === 'compare' || activeSection !== 'result') {
      setDockPinned(true)
      return
    }
    const chart = document.querySelector('[data-head-chart]')
    if (!chart || typeof IntersectionObserver === 'undefined') {
      setDockPinned(false)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => setDockPinned(entry.intersectionRatio < 0.5),
      { threshold: [0.5], rootMargin: `-${BAR_HEIGHT}px 0px 0px 0px` }
    )
    observer.observe(chart)
    return () => observer.disconnect()
  }, [panelMode, mode, activeSection, blocked])
}

/** The dock's picture: the head's fan in small, with the saved plan's median as a ghost. */
const DockChart = memo(function DockChart() {
  const t = useTranslations('workspace.dock')
  const { results, kpis } = useResultFigures()
  const labels = useTranslations('workspace')
  const calculating = useSimulationStore(
    (state) => !state.results && (state.isLoading || (state.pendingRun && !state.autoRunSuspended))
  )
  const displayReal = useDisplayReal()
  const dirty = usePlanIsDirty()
  const ghost = useSavedPlanResults()
  const { scrollToSection, panelMode, mode } = useWorkspace()
  const section = useActiveSection()
  const editorOpen = useColumnOpen()
  const compactHeight = useMediaQuery('(max-height: 520px)')
  const { busy } = useRunStatus()
  // The phone's Result tab already starts with the large asset plot.
  // Keep the miniature as the route back on every other surface.
  if (
    panelMode === 'sheet' &&
    mode === 'plan' &&
    section === 'result' &&
    !editorOpen &&
    !compactHeight &&
    kpis &&
    results
  ) {
    return (
      <FirstDrawLink
        compact
        amount={kpis.firstYearWithdrawalMonthly}
        age={Math.max(results.params.retirementAge, results.params.currentAge)}
        busy={busy}
      />
    )
  }
  return (
    <button
      type="button"
      className="ws-dock-chart"
      data-testid="dock-chart"
      aria-label={calculating ? `${labels('computing')} ${t('toHead')}` : t('toHead')}
      title={t('toHead')}
      onClick={() => scrollToSection('result', { focus: true })}
    >
      {calculating && <span className="ws-dock-computing">{labels('computing')}</span>}
      {results && (
        <MiniFanChart results={results} displayReal={displayReal} ghost={ghost} holdScale={dirty} />
      )}
    </button>
  )
})

/** The starter-plan hint belongs in the column when open. Put it in the
 * empty changes slot while that column is folded, without moving the chart. */
const FoldedExample = memo(function FoldedExample() {
  const example = useExamplePlan()
  const dismissed = useWelcomeDismissed()
  const t = useTranslations('workspace.dock')
  if (!example || dismissed) return null
  return <SetupLink className="ws-folded-example">{t('example')}</SetupLink>
})

/** The dock's figures: only this re-renders when a run lands. */
const DockFigures = memo(function DockFigures() {
  const t = useTranslations('workspace.dock')
  const { results, end } = useResultFigures()
  const { status, needsRun, busy, stale } = useRunStatus()
  const issue = useProjectionNotice()
  const retirementAge = useSimulationStore((state) =>
    state.isDirty ? null : state.params.retirementAge
  )
  const example = useExamplePlan()
  if (issue) {
    return (
      <>
        <ProjectionNotice surface="dock" issue={issue} busy={busy} />
        <div className="ws-dock-run">
          <RunStatusFigure
            surface="dock"
            status={busy ? 'running' : issue === 'missing' ? 'empty' : 'stale'}
            needsRun
            retry
          />
        </div>
      </>
    )
  }
  return (
    <>
      <div className="ws-dock-rate" data-running={status === 'running' ? 'true' : undefined}>
        <span className="ws-dock-heading">{t('rate')}</span>
        <RateFigure surface="dock" results={results} stale={stale} />
        <RateDelta surface="dock" />
      </div>
      <div className="ws-dock-end" data-running={status === 'running' ? 'true' : undefined}>
        <span className="ws-dock-heading">{t('assets')}</span>
        <span className="ws-dock-label" aria-hidden="true">
          {t('end')}
        </span>
        <EndFigure surface="dock" end={end} />
        <EndDelta surface="dock" end={end} />
      </div>
      <CoverageFigure surface="dock" results={results} />
      {retirementAge !== null && (
        <div className="ws-dock-context">
          {example ? (
            <SetupLink>
              {t('example')} <ArrowRight size={14} aria-hidden="true" />
            </SetupLink>
          ) : (
            t('retirement', { age: retirementAge })
          )}
        </div>
      )}
      <div className="ws-dock-run">
        <RunStatusFigure surface="dock" status={status} needsRun={needsRun} />
      </div>
    </>
  )
})

/**
 * The dock: the collapsed form of the result head, a 96 px strip pinned
 * under the bar (88 px in two rows on phones) — success rate and its delta,
 * end assets and their delta, how long the money lasts, a mini chart with
 * the saved plan as a ghost, the list of changes and the run status.
 *
 * From 1180 px it appears on Geldfluss, Entnahme and Wirkung, in compare mode,
 * or once less than half of the head's chart is in view; below 1180 px it is
 * always pinned. A tap on the mini chart returns to Übersicht.
 * The phone's Result tab uses that space to link to the first withdrawal.
 */
export const ResultDock = memo(function ResultDock() {
  const t = useTranslations('workspace.dock')
  const blocked = Boolean(useTimelineField())
  useDockPinning(blocked)
  const pinned = useDockPinned()
  const { panelMode } = useWorkspace()
  // From 1180 px the dock is out of the way (and out of the tab order)
  // while the head is in view. Below, CSS shows it whatever this says.
  const idle = panelMode === 'docked' && !pinned
  return (
    <section
      className="ws-dock"
      data-testid="result-dock"
      data-result-dock
      tabIndex={-1}
      data-sticky-chrome="true"
      data-pinned={pinned ? 'true' : 'false'}
      aria-label={t('label')}
      inert={idle}
    >
      {blocked ? (
        <TimelineHold compact />
      ) : (
        <div className="ws-dock-inner">
          <DockFigures />
          <DockChart />
          <div className="ws-dock-changes-slot">
            <FoldedExample />
            <ChangeMenu />
          </div>
        </div>
      )}
    </section>
  )
})
