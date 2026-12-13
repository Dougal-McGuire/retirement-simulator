'use client'

import { useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { worstDecileEnds } from '@/lib/insights/leverEffects'
import { useRateFormat } from '../ResultFigures'

interface SaturatedCalloutProps {
  base: SimulationResults
  real: boolean
  testId: string
}

/** State the baseline for the figures that replace points of success rate. */
export function SaturatedCallout({ base, real, testId }: SaturatedCalloutProps) {
  const t = useTranslations('planDashboard.scenarios')
  const tl = useTranslations('workspace.levers')
  const unit = useTranslations('simulationCompact.chart')
  const money = useMoney()
  const rate = useRateFormat()
  const ends = worstDecileEnds(base)
  const amount = real ? (ends.real ?? ends.nominal) : ends.nominal
  return (
    <div className="ws-levers-callout">
      <span data-testid={testId}>{t('saturated', { rate: rate(base.successRate) })}</span>
      <span data-testid="impact-basis" className="ws-impact-basis">
        {tl('basis', { age: base.params.endAge })} · {unit(real ? 'real' : 'nominal')}
        <strong>{money.full(amount)}</strong>
      </span>
    </div>
  )
}

/**
 * A worst-decile euro figure, labelled as such beside the number, so a row
 * read on its own never passes it off as a success rate.
 */
export function WorstDecileUnit() {
  const t = useTranslations('workspace.levers')
  // The space stays outside the unit: it is where a tight row breaks.
  return (
    <>
      {' '}
      <span className="ws-levers-effect-unit" data-testid="worst-decile-unit">
        {t('worstDecileUnit')}
      </span>
    </>
  )
}
