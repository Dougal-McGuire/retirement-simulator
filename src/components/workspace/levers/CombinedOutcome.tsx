'use client'

import { Fragment, useMemo, useRef } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { ArrowRight } from 'lucide-react'
import type { SimulationResults } from '@/types'
import { buildCompactKpis } from '@/components/simulation-compact/metrics'
import { formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { simulationContextOf } from '@/lib/stores/useSimulationContext'
import { TrialBudget } from './TrialBudget'
import { useRateFormat } from '../ResultFigures'

function figures(result: SimulationResults | null, displayReal: boolean) {
  if (!result) return null
  const metrics = buildCompactKpis(result.params, result, { displayReal })
  return {
    success: result.successRate,
    median: Math.round(metrics.medianEndWealth),
    p10: Math.round(metrics.p10EndWealth),
  }
}

const metrics = ['success', 'median', 'p10'] as const

/** Keep the same rows while the selection changes. Never let a superseded
 * amount, rate or difference stand in for the new selection. */
export function CombinedOutcome({
  age,
  current,
  projected,
  pending,
  retry,
  empty,
  available,
}: {
  age: number
  current: SimulationResults | null
  projected: SimulationResults | null
  pending: boolean
  retry?: () => void
  empty: boolean
  available: boolean
}) {
  const t = useTranslations('workspace.levers.combine')
  const points = useTranslations('simulationCompact.compare.rateChange')
  const unit = useTranslations('simulationCompact.chart')
  const locale = useLocale()
  const intl = useFormatter()
  const context = current && simulationContextOf(current.params, current)
  const rate = useRateFormat()
  const money = useMoney()
  const actual =
    useDisplayReal() &&
    (!current || !!current.assetPercentilesReal) &&
    (!projected || !!projected.assetPercentilesReal)
  const before = useMemo(() => figures(current, actual), [current, actual])
  const after = useMemo(() => figures(projected, actual), [projected, actual])
  const heading = useRef<HTMLHeadingElement>(null)
  const notice = empty
    ? t(available ? 'empty' : 'unavailable')
    : retry
      ? t('failed')
      : pending
        ? t('calculating')
        : null
  return (
    <section
      className="ws-combine-outcome"
      aria-labelledby="combination-result"
      data-testid="combined-outcome"
      data-rate={after?.success}
      data-median={after?.median}
      data-p10={after?.p10}
    >
      <header>
        <h3 ref={heading} id="combination-result" tabIndex={-1}>
          {t('outcome', { age })}
        </h3>
        <span>{unit(actual ? 'real' : 'nominal')}</span>
        {context?.hasResults && (
          <p className="ws-combine-model">
            {t(context.marketModel === 'historical' ? 'historical' : 'paths', {
              runs: intl.number(context.effectiveRuns),
            })}
          </p>
        )}
      </header>
      <div aria-live="polite" aria-atomic="true">
        <dl>
          {metrics.map((key) => {
            const format = key === 'success' ? rate : money.full
            const delta = before && after ? after[key] - before[key] : null
            return (
              <Fragment key={key}>
                <div className="ws-combine-metric">
                  <dt>{t(key)}</dt>
                  <dd className="ws-combine-values">
                    <span>
                      <span className="sr-only">{t('draft')} </span>
                      {before ? format(before[key]) : '—'}
                    </span>
                    <ArrowRight size={14} aria-hidden="true" />
                    <strong>
                      <span className="sr-only">{t('proposed')} </span>
                      {after ? format(after[key]) : '—'}
                    </strong>
                  </dd>
                  <dd
                    className="ws-combine-diff"
                    data-direction={
                      delta === null || delta === 0 ? undefined : delta > 0 ? 'gain' : 'loss'
                    }
                  >
                    <span className="sr-only">{t('difference')} </span>
                    {delta === null
                      ? '—'
                      : key === 'success'
                        ? formatSimulationRateDelta(delta, locale, points)
                        : money.signed(delta)}
                  </dd>
                </div>
                {key === 'success' && <TrialBudget current={current} projected={projected} />}
              </Fragment>
            )
          })}
        </dl>
        <div className="ws-combine-note">
          <p>{notice ?? t('explain')}</p>
          {retry && (
            <button
              type="button"
              className="ws-levers-button"
              data-testid="combine-retry"
              onClick={() => {
                heading.current?.focus({ preventScroll: true })
                heading.current?.scrollIntoView({ block: 'nearest' })
                retry()
              }}
            >
              {t('retry')}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
