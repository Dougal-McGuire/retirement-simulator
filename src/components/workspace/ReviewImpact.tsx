'use client'

import { useMemo, useState } from 'react'
import { useTranslations, useFormatter } from 'next-intl'
import type { SimulationParams, SimulationResults } from '@/types'
import { SegmentedRadio } from '@/components/ui/segmented-radio'
import { useMediaQuery } from '@/lib/hooks/useMediaQuery'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useMoney } from '@/lib/hooks/useMoney'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { buildCompactKpis } from '@/components/simulation-compact/metrics'
import { useRateFormat } from './ResultFigures'
import { selectResultsStale } from './useRunStatus'
import { useSavedComparison } from './useSavedPlanResults'
import { useUsableStoreResults } from './useUsableResults'
import { useReviewProjection } from './useReviewProjection'

type View = 'both' | 'ending' | 'budget'
interface ProjectionProps {
  view: View
  row: 'saved' | 'draft' | 'after'
  result: SimulationResults | null
  pending?: boolean
  placeholder?: string
  retry?: () => void
}

function Projection({ view, row, result, pending, placeholder, retry }: ProjectionProps) {
  const t = useTranslations('workspace.review')
  const displayReal = useDisplayReal()
  const money = useMoney()
  const rate = useRateFormat()
  const report = useTranslations('workspace.budgetResult')
  const format = useFormatter()
  const budget = result && view !== 'ending' ? reportedBudget(result) : null
  const coverage = budget ? rate(budget.rate) : '—'
  const counts = budget
    ? report('count', { held: format.number(budget.held), paths: format.number(budget.paths) })
    : null
  const end = useMemo(
    () =>
      result
        ? Math.round(buildCompactKpis(result.params, result, { displayReal }).medianEndWealth)
        : null,
    [result, displayReal]
  )
  return (
    <tr
      data-testid={`review-${row}`}
      data-rate={result?.successRate}
      data-end={end ?? undefined}
      tabIndex={row === 'draft' ? undefined : -1}
      aria-busy={pending || undefined}
      aria-live={row === 'after' ? 'polite' : undefined}
      aria-atomic={row === 'after' || undefined}
    >
      <th scope="row" className="review-version">
        {t(row)}
      </th>
      {result && end !== null ? (
        <>
          <td className="review-horizon">{result.params.endAge}</td>
          {view !== 'budget' && (
            <>
              <td className="review-rate">{rate(result.successRate)}</td>
              <td className="review-end-value">{money.full(end)}</td>
            </>
          )}
          {view !== 'ending' && (
            <>
              <td className="review-amount" data-testid="review-target">
                {budget ? money.full(budget.target, { cents: 'auto' }) : '—'}
              </td>
              <td
                className="review-percent"
                data-testid="review-covered"
                aria-label={counts ? coverage + ' · ' + counts : t('noTarget')}
              >
                {coverage}
              </td>
            </>
          )}
        </>
      ) : (
        <td colSpan={view === 'both' ? 5 : 3} className="review-wait">
          {retry ? (
            <button
              type="button"
              className="workspace-button"
              onClick={(event) => {
                // Keep focus on the answer as the retry button disappears.
                event.currentTarget.closest('tr')?.focus({ preventScroll: true })
                retry()
              }}
            >
              {t(row === 'saved' ? 'retrySaved' : 'retry')}
            </button>
          ) : pending ? (
            t('calculating')
          ) : (
            (placeholder ?? t('unavailable'))
          )}
        </td>
      )}
    </tr>
  )
}

/** Keep all horizons in view. A change to the last year can put the three
 * ending balances at different ages, so there is no cross-age € delta. */
export function ReviewImpact({
  target,
  issue,
  all,
}: {
  target: SimulationParams | null
  issue: boolean
  all: boolean
}) {
  const t = useTranslations('workspace.review')
  const unit = useTranslations('simulationCompact.chart')
  const displayReal = useDisplayReal()
  const { result: saved, pending, retry } = useSavedComparison()
  const current = useUsableStoreResults()
  const stale = useSimulationStore(selectResultsStale)
  const running = useSimulationStore(
    (state) => state.isLoading || (state.pendingRun && !state.autoRunSuspended)
  )
  const preview = useReviewProjection(all || issue ? null : target)
  // The short landscape layout puts this table beside the change list.
  // Keep the user's choice on rotation. Both views use the same projection.
  const compact = useMediaQuery('(max-width: 675px), (max-height: 490px)')
  const [budget, setBudget] = useState(false)
  const view: View = compact ? (budget ? 'budget' : 'ending') : 'both'
  return (
    <>
      {compact && (
        <SegmentedRadio
          className="review-target-views"
          ariaLabel={t('measures')}
          testId="review-measures"
          options={[
            { value: false, label: t('endingView') },
            { value: true, label: t('budgetView') },
          ]}
          value={budget}
          onChange={setBudget}
        />
      )}
      <table className="review-impact" data-view={view} aria-label={t('outcome')}>
        <thead>
          <tr>
            <th scope="col" className="review-version">
              {unit(displayReal || view === 'budget' ? 'real' : 'nominal')}
            </th>
            <th scope="col" className="review-horizon">
              {t('through')}
            </th>
            {view !== 'budget' && (
              <>
                <th scope="col" className="review-rate">
                  {t('success')}
                </th>
                <th scope="col" className="review-end-value">
                  {t('end')}
                </th>
              </>
            )}
            {view !== 'ending' && (
              <>
                <th scope="col" className="review-amount" aria-label={t('budgetToday')}>
                  {t(compact ? 'monthly' : 'budgetToday')}
                </th>
                <th scope="col" className="review-percent" aria-label={t('everyYear')}>
                  {t(compact ? 'covered' : 'everyYear')}
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          <Projection view={view} row="saved" result={saved} pending={pending} retry={retry} />
          <Projection
            view={view}
            row="draft"
            result={stale ? null : current}
            pending={running && (!current || stale)}
          />
          <Projection
            view={view}
            row="after"
            result={issue || !target ? null : all ? saved : preview.result}
            pending={all && !issue && target ? pending : preview.pending}
            retry={preview.retry}
            placeholder={issue ? '—' : !target ? t('pick') : undefined}
          />
        </tbody>
      </table>
    </>
  )
}
