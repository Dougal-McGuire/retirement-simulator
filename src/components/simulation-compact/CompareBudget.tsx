'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'

const BudgetSnapshot = dynamic(() =>
  import('@/components/plans/BudgetSnapshot').then((m) => m.BudgetSnapshot)
)

interface Column {
  id: string
  name: string
  result: SimulationResults
}

/** Use the actual comparison runs. The selected plans can mix historical
 * starts and simulated paths, or have different spending targets. */
export function CompareBudget({ columns }: { columns: Column[] }) {
  const t = useTranslations('simulationCompact.compare')
  const report = useTranslations('workspace.budgetResult')
  const points = useTranslations('simulationCompact.compare.rateChange')
  const money = useMoney()
  const format = useFormatter()
  const locale = useLocale()
  const [open, inspect] = useState<{
    id: string
    result: SimulationResults
    trigger: HTMLButtonElement
  } | null>(null)
  const rows = columns.map((column) => ({ ...column, budget: reportedBudget(column.result) }))
  if (!rows.some((row) => row.budget)) return null
  const first = rows[0]
  const shared = first.budget
  const base = first.result.params
  return (
    <tr className="compare-budget" data-testid="compare-budget">
      <th scope="row" aria-label={t('annualBudget') + ' · ' + t('monthlyToday')}>
        <span className="compare-metric-full">{t('annualBudget')}</span>
        <span className="compare-metric-short">{t('shortBudget')}</span>
        <small>{t('monthlyToday')}</small>
      </th>
      {rows.map(({ id, name, result, budget }) => {
        if (!budget) return <td key={id}>—</td>
        const { params } = result
        const { held, paths, rate, target } = budget
        const amount = money.full(target, { cents: 'auto' })
        const delta =
          id !== first.id &&
          shared &&
          shared.target === target &&
          params.currentAge === base.currentAge &&
          params.endAge === base.endAge
            ? rate - shared.rate
            : null
        return (
          <td key={id}>
            <button
              type="button"
              aria-haspopup="dialog"
              data-testid="compare-budget-plan"
              onClick={(event) => inspect({ id, result, trigger: event.currentTarget })}
            >
              <span className="sr-only">
                {name} · {report(params.lifestyleFloorMonthlyReal ? 'minimum' : 'budget')}{' '}
              </span>
              <strong>{formatSimulationRate(rate, locale)}</strong>
              <span>{amount}</span>
              <span className="sr-only">
                {' '}
                {report('count', { held: format.number(held), paths: format.number(paths) })}
              </span>
              {delta !== null && (
                <span
                  className="compare-delta"
                  data-direction={delta === 0 ? undefined : delta > 0 ? 'up' : 'down'}
                >
                  {formatSimulationRateDelta(delta, locale, points)}
                </span>
              )}
            </button>
            {open?.id === id && open.result === result && (
              <BudgetSnapshot
                results={result}
                planName={name}
                trigger={open.trigger}
                close={() => inspect(null)}
              />
            )}
          </td>
        )
      })}
    </tr>
  )
}
