'use client'

import { memo, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { FanChartCard } from '@/components/simulation-compact/FanChartCard'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { useMoney } from '@/lib/hooks/useMoney'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useActivePlanId, usePlanIsDirty, useSimulationStore } from '@/lib/stores/simulationStore'
import { simulationContextOf } from '@/lib/stores/useSimulationContext'
import { ChangeRow } from '../ChangeChips'
import {
  EndDelta,
  EndFigure,
  RateDelta,
  RateFigure,
  ProjectionNotice,
  RunStatusFigure,
  useResultFigures,
  useRunStatus,
} from '../ResultFigures'
import { Skeleton } from '../Skeleton'
import { useSavedComparison } from '../useSavedPlanResults'
import { useUsableResults } from '../useUsableResults'
import { useWorkspace } from '../WorkspaceProvider'
import { useProjectionNotice } from '../useRunStatus'
import { useWorkspaceUiStore } from '../useWorkspaceUiStore'
import { SimulationPrecision } from '@/components/simulation-compact/SimulationPrecision'
import { ShortfallDetails } from './ShortfallDetails'

/**
 * The head's two lines of figures. Reads the store's results directly (never
 * the page's deferred copy) and nothing else re-renders with it, so it is
 * the first thing to commit when a run lands — before the chart below it
 * and every section under it.
 *
 * Rate line: the one large numeral, its delta against the saved plan, one
 * plain sentence, the run status. Facts line: how long the money lasts, what
 * is left at the end (with its own delta), the first withdrawal, and the bad
 * case in muted text. Below 1180 px the dock above carries the numeral, the
 * delta and the status; the sentence and the facts stay here.
 */
const HeadNumbers = memo(function HeadNumbers() {
  const t = useTranslations('workspace')
  const tu = useTranslations('workspace.units')
  const money = useMoney()
  const displayReal = useDisplayReal()
  const { results, kpis, rate, end } = useResultFigures()
  const { status, needsRun, busy, stale } = useRunStatus()
  const issue = useProjectionNotice()
  const endAge = useSimulationStore((state) => state.params.endAge)
  const { scrollToSection } = useWorkspace()
  const context = useMemo(
    () => (results ? simulationContextOf(results.params, results) : null),
    [results]
  )

  const sentence =
    results && context && rate !== null
      ? t(
          context.successDefinition === 'legacyConditioned'
            ? 'verdict.sentenceLegacy'
            : 'verdict.sentence',
          { end: results.params.endAge }
        )
      : null
  const horizon = results?.params.endAge ?? endAge

  const headline = (
    <div
      className="ws-head-rate"
      data-testid="verdict"
      tabIndex={-1}
      data-issue={issue ?? undefined}
      data-running={status === 'running' ? 'true' : undefined}
    >
      {issue ? (
        <ProjectionNotice surface="head" issue={issue} busy={busy} />
      ) : (
        <>
          <span className="ws-head-figures">
            <RateFigure surface="head" rate={rate} />
            <span className="ws-rate-track" aria-hidden="true">
              <span style={{ width: (rate ?? 0) + '%' }} />
            </span>
          </span>
          <div className="ws-head-summary">
            <p className="ws-head-sentence">
              {stale
                ? t('verdict.previous')
                : (sentence ?? t(status === 'running' ? 'computing' : 'status.empty'))}
            </p>
            {results && (
              <p className="ws-head-precision">
                <SimulationPrecision results={results} />
              </p>
            )}
          </div>
        </>
      )}
      <span className="ws-head-run">
        {!issue && <RateDelta surface="head" />}
        <RunStatusFigure
          surface="head"
          status={issue && !busy ? (issue === 'missing' ? 'empty' : 'stale') : status}
          needsRun={needsRun || !!issue}
          retry={!!issue}
          showLabel={!issue}
        />
      </span>
    </div>
  )
  if (issue === 'missing') return headline
  return (
    <>
      {headline}
      <dl
        className="ws-head-facts"
        data-testid="kpi-strip"
        data-running={status === 'running' ? 'true' : undefined}
      >
        <div data-fact="lasts">
          <dt>{t('head.lastsTo')}</dt>
          <dd className="ws-head-fact">
            {kpis ? (
              kpis.lastsToMedian === null ? (
                `${horizon}+`
              ) : (
                String(kpis.lastsToMedian)
              )
            ) : (
              <Skeleton width={36} height={16} />
            )}
          </dd>
          {kpis && (
            <dd
              className="ws-head-fact-sub"
              data-testid="lasts-p10"
              title={t('head.lastsToP10Hint')}
            >
              {t('head.lastsToP10', {
                age: kpis.lastsToP10 === null ? `${horizon}+` : String(kpis.lastsToP10),
              })}
            </dd>
          )}
        </div>
        <div data-fact="end">
          <dt>{t('head.atEnd')}</dt>
          <dd className="ws-head-fact ws-head-fact-row">
            <EndFigure surface="head" end={end} />
            {!issue && <EndDelta surface="head" end={end} />}
          </dd>
          {kpis?.medianEndWealthAfterTax != null &&
            kpis.medianEndWealth > 0 &&
            Math.abs(kpis.medianEndWealth - kpis.medianEndWealthAfterTax) >= 500 && (
              <dd
                className="ws-head-fact-sub"
                data-testid="end-after-tax"
                title={t('head.afterTaxHint')}
              >
                {t('head.afterTax', { value: money.compact(kpis.medianEndWealthAfterTax) })}
              </dd>
            )}
        </div>
        <div data-fact="draw">
          <dt>{t(displayReal ? 'head.firstDrawReal' : 'head.firstDraw')}</dt>
          <dd className="ws-head-fact">
            {kpis ? (
              <button
                type="button"
                className="ws-link-button"
                title={t('head.firstDrawHint')}
                onClick={() => {
                  useWorkspaceUiStore.setState({ withdrawalTab: 'corridor' })
                  scrollToSection('withdrawal', { focus: true })
                }}
              >
                {tu('monthly', {
                  amount: money.full(Math.round(kpis.firstYearWithdrawalMonthly)),
                })}
              </button>
            ) : (
              <Skeleton width={96} height={16} />
            )}
          </dd>
          <dd className="ws-head-fact-sub">{t('head.grossAverage')}</dd>
        </div>
        <div className="ws-head-fact-quiet" data-fact="bad">
          <dt>{t('head.badCase')}</dt>
          <dd className="ws-head-fact">
            {kpis ? (
              results?.shortfallDetails ? (
                <button
                  type="button"
                  className="ws-link-button"
                  data-testid="bad-case-link"
                  title={t('head.badCaseHint')}
                  onClick={() => {
                    const details = document.querySelector<HTMLDetailsElement>(
                      '[data-testid="shortfall-details"]'
                    )
                    if (!details) return
                    if (details.open)
                      details.scrollIntoView({ block: 'start', behavior: 'instant' })
                    else details.open = true
                    details.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
                  }}
                >
                  {money.compact(kpis.p10EndWealth)}
                </button>
              ) : (
                money.compact(kpis.p10EndWealth)
              )
            ) : (
              <Skeleton width={72} height={16} />
            )}
          </dd>
          <dd className="ws-head-fact-sub">{t('head.p10', { age: horizon })}</dd>
        </div>
      </dl>
    </>
  )
})

/** The fan chart only redraws for a new result, ghost, display mode or scale hold. */
const MemoFanChartCard = memo(FanChartCard)

/** The chart's frame before the first result, at its final height. */
function FanSkeleton() {
  const t = useTranslations('simulationCompact.chart')
  const displayReal = useDisplayReal()
  const currentAge = useSimulationStore((state) => state.params.currentAge)
  const endAge = useSimulationStore((state) => state.params.endAge)
  const retirementAge = useSimulationStore((state) => state.params.retirementAge)
  const fraction = (retirementAge - currentAge) / Math.max(1, endAge - currentAge)
  return (
    <div className="ws-fan">
      <div className="ws-fan-head" aria-hidden="true">
        <div className="ws-fan-heading">
          <span className="ws-fan-title">{t('title')}</span>
        </div>
        <div className="ws-fan-legend">
          <Skeleton height={12} width="6rem" />
          <Skeleton height={12} width="7rem" />
        </div>
        <span className="ws-fan-unit">{displayReal ? t('real') : t('nominal')}</span>
      </div>
      <div className="ws-chart-plot">
        <Skeleton variant="chart" height="100%" />
        {/* This milestone is known from the inputs, even before a run. */}
        {fraction >= 0 && fraction <= 1 && (
          <span
            className="ws-fan-pending-marker"
            style={{ left: `min(calc(100% - 1px), ${fraction * 100}%)` }}
          >
            <span
              className="ws-fan-marker"
              data-marker="retirement"
              data-side={fraction > 0.5 ? 'before' : 'after'}
            >
              {t('retirementMarker', { age: retirementAge })}
            </span>
          </span>
        )}
      </div>
      <div className="ws-chart-axis" aria-hidden="true">
        <span style={{ left: '0%' }}>{currentAge}</span>
        <span style={{ left: '100%' }}>{endAge}</span>
      </div>
      <div className="ws-year-reader">
        <Skeleton height={44} width="8rem" />
        <Skeleton height={44} width="5rem" />
        <Skeleton height={44} width="7rem" />
        <Skeleton height={44} width="5rem" />
      </div>
    </div>
  )
}

/** A failed first run has no earlier chart to show. The three ages are
 * known from the draft and remain editable in the column. */
function PlanDates() {
  const t = useTranslations('workspace.timing')
  const params = useSimulationStore((state) => state.params)
  return (
    <dl className="ws-plan-dates" data-testid="projection-dates">
      {(['currentAge', 'retirementAge', 'endAge'] as const).map((field) => (
        <div key={field}>
          <dt>{t(field)}</dt>
          <dd>{params[field]}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The head's picture. Inside the page's deferred results scope: when a run
 * lands, the figures above commit first and the fan follows in an
 * interruptible render. While the plan is dirty the saved plan's result is
 * drawn under it as a ghost and the value axis holds still.
 */
const HeadChart = memo(function HeadChart() {
  const planId = useActivePlanId()
  const results = useUsableResults()
  const displayReal = useDisplayReal()
  const dirty = usePlanIsDirty()
  const { result: ghost, pending, retry } = useSavedComparison()
  const t = useTranslations('workspace.review')
  const issue = useProjectionNotice()
  if (issue === 'missing') return <PlanDates />
  if (!results) return <FanSkeleton />
  return (
    <SectionBoundary name="chart-fan">
      {!issue && (retry || pending) && (
        <div className="ws-saved-comparison" data-failed={!!retry || undefined}>
          <span role="status">{t(retry ? 'savedInterrupted' : 'loadingSaved')}</span>
          {retry && (
            <button
              type="button"
              className="workspace-button"
              data-testid="saved-comparison-retry"
              onClick={() => {
                document.getElementById('result-assets-title')?.focus({ preventScroll: true })
                retry()
              }}
            >
              {t('retrySaved')}
            </button>
          )}
        </div>
      )}
      <MemoFanChartCard
        key={planId}
        results={results}
        displayReal={displayReal}
        ghost={issue ? null : ghost}
        holdScale={dirty}
      />
    </SectionBoundary>
  )
})

/**
 * The result head (`#result`): the top of the canvas and the full form of
 * the always-visible result area — figures, the fan chart with the saved
 * plan as a ghost, the row of changes, and the three anchors into the canvas
 * below. Once less than half of its chart is on screen, the dock takes over.
 */
export const ResultHead = memo(function ResultHead() {
  const t = useTranslations('workspace')
  return (
    <section
      id="result"
      aria-labelledby="result-title"
      className="ws-section ws-head"
      data-section="result"
    >
      <h2 id="result-title" tabIndex={-1} className="sr-only">
        {t('sections.result.title')}
      </h2>
      <HeadNumbers />
      <div className="ws-head-chart" data-head-chart>
        <HeadChart />
      </div>
      <ShortfallDetails />
      <ChangeRow />
    </section>
  )
})
