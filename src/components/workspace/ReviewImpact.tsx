'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import type { SimulationParams, SimulationResults } from '@/types'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useMoney } from '@/lib/hooks/useMoney'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { buildCompactKpis } from '@/components/simulation-compact/metrics'
import { useRateFormat } from './ResultFigures'
import { selectResultsStale } from './useRunStatus'
import { useSavedComparison } from './useSavedPlanResults'
import { useUsableStoreResults } from './useUsableResults'
import { useReviewProjection } from './useReviewProjection'

interface ProjectionProps {
  row: 'saved' | 'draft' | 'after'
  result: SimulationResults | null
  pending?: boolean
  placeholder?: string
  retry?: () => void
}

function Projection({ row, result, pending, placeholder, retry }: ProjectionProps) {
  const t = useTranslations('workspace.review')
  const displayReal = useDisplayReal()
  const money = useMoney()
  const rate = useRateFormat()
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
      <th scope="row">{t(row)}</th>
      {result && end !== null ? (
        <>
          <td>{result.params.endAge}</td>
          <td>{rate(result.successRate)}</td>
          <td>{money.full(end)}</td>
        </>
      ) : (
        <td colSpan={3} className="review-wait">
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
  return (
    <table className="review-impact" aria-label={t('outcome')}>
      <thead>
        <tr>
          <th scope="col">{unit(displayReal ? 'real' : 'nominal')}</th>
          <th scope="col">{t('through')}</th>
          <th scope="col">{t('success')}</th>
          <th scope="col">{t('end')}</th>
        </tr>
      </thead>
      <tbody>
        <Projection row="saved" result={saved} pending={pending} retry={retry} />
        <Projection
          row="draft"
          result={stale ? null : current}
          pending={running && (!current || stale)}
        />
        <Projection
          row="after"
          result={issue || !target ? null : all ? saved : preview.result}
          pending={all && !issue && target ? pending : preview.pending}
          retry={preview.retry}
          placeholder={issue ? '—' : !target ? t('pick') : undefined}
        />
      </tbody>
    </table>
  )
}
