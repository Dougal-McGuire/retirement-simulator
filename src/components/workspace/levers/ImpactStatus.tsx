import type { RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { revealWorkspaceRegion } from '../workspaceNav'
import type { MeasurementStatus } from './useLeverMeasurements'

/** Keep the live region mounted, but only announce a failure. The page
 * already announces updated plan results, and speaking every step would
 * interrupt the next edit. */
export function ImpactStatus({
  state,
  progress,
  retry,
  heading,
}: MeasurementStatus & { heading: RefObject<HTMLHeadingElement | null> }) {
  const t = useTranslations('workspace.levers')
  const blocked = state === 'blocked'
  return (
    <>
      <div className={retry ? 'ws-impact-error' : 'sr-only'}>
        <p role={blocked ? undefined : 'status'}>
          {retry && t(blocked ? 'planInterrupted' : 'interrupted')}
        </p>
        {retry && (
          <button
            type="button"
            className="ws-levers-button"
            data-testid="impact-retry"
            onClick={() => {
              const title = heading.current
              if (title) {
                title.focus({ preventScroll: true })
                revealWorkspaceRegion(title)
              }
              retry()
            }}
          >
            {t(blocked ? 'planRetry' : 'retry')}
          </button>
        )}
      </div>
      {(state === 'pending' || state === 'stale') && (
        <p className="ws-levers-status" data-testid="impact-progress">
          {progress
            ? t('progress', { completed: progress.completed, total: progress.total })
            : t(state === 'stale' ? 'waiting' : 'measuring')}
        </p>
      )}
    </>
  )
}

/** The first set of results determines the order. Preserve the final row
 * height, but do not expose targets that could move under a finger. */
export function RankingPlaceholder() {
  return (
    <span className="ws-ranking-placeholder" aria-hidden="true">
      <span className="ws-skeleton" />
      <span className="ws-skeleton" />
      <span className="ws-skeleton" />
    </span>
  )
}
