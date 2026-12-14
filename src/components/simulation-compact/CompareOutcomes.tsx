'use client'

import { Pencil } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { Plan, SimulationParams, SimulationResults } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { CompareBudget } from './CompareBudget'
import type { CompactKpis } from './metrics'

interface Outcome {
  plan: Plan
  params: SimulationParams
  results: SimulationResults
  kpis: CompactKpis
}

interface CompareOutcomesProps {
  onEditPlan: (id: string, invoker: HTMLButtonElement) => void
  base: Outcome
  others: Outcome[]
  displayReal: boolean
  name: (plan: Plan) => string
}

/** One column per selected plan. When periods differ, a longer forecast
 * must not look like additional funded years won by changing a plan. */
export function CompareOutcomes({
  base,
  others,
  displayReal,
  name,
  onEditPlan,
}: CompareOutcomesProps) {
  const t = useTranslations('simulationCompact.compare')
  const chart = useTranslations('simulationCompact.chart')
  const display = useTranslations('simulation.display')
  const tRateChange = useTranslations('simulationCompact.compare.rateChange')
  const locale = useLocale()
  const money = useMoney()
  const runs = [base, ...others]
  const samePeriod = (run: Outcome) =>
    run.params.currentAge === base.params.currentAge && run.params.endAge === base.params.endAge
  const difference = (value: number, label: string, neutral = false) => (
    <span
      className="compare-delta"
      data-direction={neutral || value === 0 ? undefined : value > 0 ? 'up' : 'down'}
    >
      {label}
    </span>
  )
  const amount = (euro: number) => (
    <span title={money.full(euro)}>
      <span aria-hidden="true">{money.compact(euro)}</span>
      <span className="sr-only">{money.full(euro)}</span>
    </span>
  )
  const currencyDelta = (value: number, neutral = false) =>
    difference(
      Math.round(value),
      Math.abs(value) < 1000 ? money.signed(value) : money.delta(value),
      neutral
    )
  const metric = (
    key: 'success' | 'lastsTo' | 'firstYearDraw' | 'medianEnd',
    value: (run: Outcome) => ReactNode,
    delta: (run: Outcome) => ReactNode
  ) => (
    <tr>
      <th scope="row" aria-label={t(`kpi.${key}`)}>
        <span className="compare-metric-full">{t(`kpi.${key}`)}</span>
        <span className="compare-metric-short">{t(`compactKpi.${key}`)}</span>
      </th>
      {runs.map((run) => (
        <td key={run.plan.id}>
          <strong>{value(run)}</strong>
          {run !== base && samePeriod(run) && delta(run)}
        </td>
      ))}
    </tr>
  )

  return (
    <div className="compare-outcomes" data-count={runs.length}>
      <table aria-label={t('outcomes')}>
        <thead>
          <tr>
            <th scope="col" aria-label={chart(displayReal ? 'real' : 'nominal')}>
              {display(displayReal ? 'real' : 'nominal')}
            </th>
            {runs.map((run, i) => {
              const label = name(run.plan)
              const ages = `${run.params.currentAge}–${run.params.endAge}`
              const title = t('editPlanAria', { name: `${label} ${ages}` })
              const column = i === 0 ? [label, t('reference'), ages] : [label, ages]
              return (
                <th
                  key={run.plan.id}
                  scope="col"
                  data-testid="compare-plan-result"
                  aria-label={column.join(' · ')}
                >
                  <button
                    className="compare-edit-heading"
                    type="button"
                    aria-label={title}
                    title={title}
                    onClick={(event) => onEditPlan(run.plan.id, event.currentTarget)}
                  >
                    <span>
                      <Pencil size={12} aria-hidden="true" />
                      {label}
                    </span>{' '}
                    <span>{ages}</span>
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {metric(
            'success',
            (run) => formatSimulationRate(run.kpis.successRate, locale),
            (run) => {
              const delta = run.kpis.successRate - base.kpis.successRate
              return difference(delta, formatSimulationRateDelta(delta, locale, tRateChange))
            }
          )}
          <CompareBudget
            columns={runs.map(({ plan, results }) => ({
              id: plan.id,
              name: name(plan),
              result: results,
            }))}
          />
          {metric(
            'lastsTo',
            (run) => run.kpis.lastsToMedian ?? run.params.endAge + '+',
            (run) => {
              const a = base.kpis.lastsToMedian
              const b = run.kpis.lastsToMedian
              if (a === null || b === null || a === b) return null
              return difference(b - a, (b > a ? '+' : '−') + Math.abs(b - a) + ' ' + t('kpi.years'))
            }
          )}
          {metric(
            'firstYearDraw',
            (run) => amount(run.kpis.firstYearWithdrawal),
            (run) =>
              currencyDelta(run.kpis.firstYearWithdrawal - base.kpis.firstYearWithdrawal, true)
          )}
          {metric(
            'medianEnd',
            (run) => amount(run.kpis.medianEndWealth),
            (run) => currencyDelta(run.kpis.medianEndWealth - base.kpis.medianEndWealth)
          )}
        </tbody>
      </table>
      <p>
        {runs.every(samePeriod) ? t('deltaFrom', { name: name(base.plan) }) : t('differentPeriods')}
      </p>
    </div>
  )
}
