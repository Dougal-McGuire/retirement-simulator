'use client'

import { useMemo, type MouseEvent } from 'react'
import { useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { spendingCoverage } from './coverage'
import { coverageIntent, useDraftReview } from './DraftReviewProvider'
import { Skeleton } from './Skeleton'

/** Both entry points describe the same first crossing. No plus sign
 * for an old result that did not record the annual funding counts. */
export function CoverageFigure({
  results,
  surface,
}: {
  results: SimulationResults | null
  surface: 'dock' | 'head'
}) {
  const t = useTranslations('workspace')
  const { open, keepAmountFocus } = useDraftReview()
  const series = useMemo(() => spendingCoverage(results), [results])
  const end = series?.rows.at(-1)?.age
  const age = series ? String(series.median ?? `${end}+`) : '—'
  const trigger = {
    ...coverageIntent,
    'data-testid': `coverage-${surface}`,
    'aria-label': t('coverage.open', { age }),
    'aria-haspopup': 'dialog' as const,
    title: t('coverage.title'),
    onMouseDown: keepAmountFocus,
    onClick: (event: MouseEvent<HTMLButtonElement>) =>
      open(event.currentTarget, undefined, 'coverage'),
  }
  if (surface === 'dock') {
    const content = (
      <>
        <span className="ws-dock-heading">{t('dock.duration')} </span>
        <span className="ws-dock-age">{age}</span>
        <span className="ws-dock-until">{series ? t('dock.lastsTo', { age }) : null}</span>
      </>
    )
    return series ? (
      <button type="button" className="ws-dock-lasts" {...trigger}>
        {content}
      </button>
    ) : (
      <div className="ws-dock-lasts">{content}</div>
    )
  }
  return (
    <div data-fact="lasts">
      <dt>{t('head.lastsTo')}</dt>
      <dd className="ws-head-fact">
        {series ? (
          <button type="button" className="ws-link-button ws-coverage-open" {...trigger}>
            {age}
          </button>
        ) : results ? (
          '—'
        ) : (
          <Skeleton width={36} height={16} />
        )}
      </dd>
      {series && (
        <dd className="ws-head-fact-sub" data-testid="lasts-p10" title={t('head.lastsToP10Hint')}>
          {series.tenth === null
            ? t('head.lastsToP10', { age: `${end}+` })
            : t('coverage.tenth', { age: series.tenth })}
        </dd>
      )}
    </div>
  )
}
