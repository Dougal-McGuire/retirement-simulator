'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { InfoTip } from '@/components/ui/info-tip'
import { buildSimulationContext, formatSamplingInterval95 } from '@/lib/simulation/context'
import type { SimulationResults } from '@/types'

/** Counts and sampling precision from the result actually on screen. In the
 * head the interval moves into the explanation: read as a range of outcomes
 * it would promise far more than the number of paths can say. */
export function SimulationPrecision({
  results,
  brief = false,
}: {
  results: SimulationResults
  brief?: boolean
}) {
  const t = useTranslations('simulation.precision')
  const format = useFormatter()
  const { effectiveRuns, successCount, marketModel, historical } = buildSimulationContext(
    results.params,
    results
  )
  const counts = { successes: format.number(successCount), runs: format.number(effectiveRuns) }
  if (marketModel === 'historical') {
    return (
      <span data-testid="simulation-precision">
        {t('historical', counts)}{' '}
        <InfoTip
          label={t('historicalLabel')}
          content={t('historicalDetail', {
            first: historical.firstYear,
            last: historical.lastYear,
          })}
        />
      </span>
    )
  }
  const interval = formatSamplingInterval95(successCount, effectiveRuns, format.number)
  if (brief) {
    return (
      <span data-testid="simulation-precision" className="ws-precision-count">
        <span>{t('monteCarlo', counts)}</span>{' '}
        <InfoTip label={t('intervalLabel')} content={t('intervalBrief', interval)} />
      </span>
    )
  }
  return (
    <span data-testid="simulation-precision" className="ws-precision-groups">
      <span>{t('monteCarlo', counts)}</span>
      <span className="ws-precision-separator" aria-hidden="true">
        {' '}
        ·{' '}
      </span>
      <span className="ws-precision-interval">
        <span>{t('interval', interval)}</span>{' '}
        <InfoTip label={t('intervalLabel')} content={t('intervalDetail')} />
      </span>
    </span>
  )
}
