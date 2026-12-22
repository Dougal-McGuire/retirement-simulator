'use client'

import { useLocale, useTranslations } from 'next-intl'
import { formatSimulationRateRange } from '@/lib/format/simulationRate'
import type { SimulationResults } from '@/types'
import { useReturnRange } from './levers/useAssumptionChecks'
import { leversIntent } from './sections/LeversSection'
import { useWorkspace } from './WorkspaceProvider'

/**
 * The success rate at one point less and one point more return. This is the
 * uncertainty that matters: the number of paths narrows the sampling error,
 * nobody can narrow the return of the next decades. The line keeps its size
 * while the two runs are pending, so the chart below it never moves.
 */
export function ReturnRange({ results }: { results: SimulationResults }) {
  const t = useTranslations('workspace.assumptions')
  const locale = useLocale()
  const { state, rates } = useReturnRange()
  const { scrollToSection } = useWorkspace()
  // Recorded history brings its own returns.
  if (results.params.marketModel === 'historical') return null
  const failed = state === 'error' || state === 'blocked'
  return (
    <span className="ws-return-range" data-testid="return-range" data-state={state}>
      <button
        type="button"
        className="ws-link-button"
        title={t('open')}
        {...leversIntent}
        onClick={() => scrollToSection('levers', { fieldId: 'levers-assumptions-title' })}
      >
        {t('range')}
      </button>{' '}
      <span className="ws-return-range-value">
        {rates?.length ? (
          <strong>{formatSimulationRateRange(rates, locale)}</strong>
        ) : failed ? (
          '–'
        ) : (
          <span className="ws-skeleton" aria-hidden="true" />
        )}
      </span>
    </span>
  )
}
