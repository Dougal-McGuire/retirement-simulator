'use client'

import { ArrowRight } from 'lucide-react'
import { useLocale, useFormatter, useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'

/** Lower spending can lower the target itself. Never advertise the
 * difference between coverage rates as a gain for the same budget. */
export function TrialBudget({
  current,
  projected,
}: {
  current: SimulationResults | null
  projected: SimulationResults | null
}) {
  const t = useTranslations('workspace.levers.combine')
  const report = useTranslations('workspace.budgetResult')
  const points = useTranslations('simulationCompact.compare.rateChange')
  const locale = useLocale()
  const format = useFormatter()
  const money = useMoney()
  const before = current && reportedBudget(current)
  const after = projected && reportedBudget(projected)
  if (!before && !after) return null
  const first = current && Math.max(current.params.currentAge, current.params.retirementAge)
  const next = projected && Math.max(projected.params.currentAge, projected.params.retirementAge)
  const delta = before && after && before.target === after.target ? after.rate - before.rate : null
  const value = (entry: typeof before, proposal: boolean) => {
    const available = proposal ? projected : current
    const rate = entry ? formatSimulationRate(entry.rate, locale) : available ? t('noBudget') : '—'
    return (
      <span data-testid={proposal ? 'trial-budget-next' : 'trial-budget-draft'}>
        <span className="sr-only">{t(proposal ? 'proposed' : 'draft')} </span>
        {proposal ? <b>{rate}</b> : rate}
        {entry && (
          <>
            <small>{money.full(entry.target, { cents: 'auto' })}</small>
            <small>
              {report('count', {
                held: format.number(entry.held),
                paths: format.number(entry.paths),
              })}
            </small>
          </>
        )}
      </span>
    )
  }
  return (
    <div className="ws-combine-metric ws-combine-budget" data-testid="trial-budget">
      <dt>
        {report(current?.params.lifestyleFloorMonthlyReal ? 'minimum' : 'budget')}
        <span>{t('monthlyReal')}</span>
      </dt>
      <dd className="ws-combine-values">
        {value(before, false)}
        <ArrowRight size={14} aria-hidden="true" />
        {value(after, true)}
      </dd>
      <dd
        className="ws-combine-diff"
        data-testid="trial-budget-change"
        data-direction={delta === null || delta === 0 ? undefined : delta > 0 ? 'gain' : 'loss'}
      >
        <span className="sr-only">{t('difference')} </span>
        {delta !== null
          ? formatSimulationRateDelta(delta, locale, points)
          : before && after
            ? t('differentAmount')
            : '—'}
        {first !== null && next !== null && (
          <small>
            {first === next ? t('fromAge', { age: first }) : t('newStart', { first, next })}
          </small>
        )}
      </dd>
    </div>
  )
}
