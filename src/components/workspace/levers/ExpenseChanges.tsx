'use client'

import type { MouseEventHandler } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown } from 'lucide-react'
import type { SimulationParams } from '@/types'
import { expenseChanges } from '@/lib/insights/expenseChanges'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { flowWindowLabel } from '@/lib/plans/flowWindow'
import { useMoney } from '@/lib/hooks/useMoney'

export function ExpenseChanges({
  base,
  proposal,
  onMouseDown,
}: {
  base: SimulationParams
  proposal: SimulationParams
  onMouseDown?: MouseEventHandler<HTMLElement>
}) {
  const t = useTranslations('workspace.levers.expenses')
  const tf = useTranslations('setup.cashFlows')
  const money = useMoney()
  const amount = (value: number) => money.full(value, { cents: 'auto' })
  const rows = expenseChanges(base, proposal)
  if (!rows.length) return null
  return (
    <details className="ws-spending-changes" data-testid="spending-changes">
      <summary onMouseDown={onMouseDown}>
        <span>
          {t('title')} ({rows.length})
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <ul>
        {rows.map(({ flow, next }) => {
          const diff = next - flow.amount
          return (
            <li key={flow.id} data-expense={flow.id}>
              <div>
                <strong>{cashFlowDisplayName(flow, (key) => tf(`defaults.${key}`))}</strong>
                <span>
                  {flowWindowLabel(flow, base, tf)} · {tf(`frequency.${flow.frequency}`)}
                </span>
              </div>
              <dl>
                <div>
                  <dt>{t('current')}</dt>
                  <dd>{amount(flow.amount)}</dd>
                </div>
                <div>
                  <dt>{t('next')}</dt>
                  <dd>{amount(next)}</dd>
                </div>
                <div>
                  <dt>{t('change')}</dt>
                  <dd>
                    {diff < 0 ? '−' : '+'}
                    {amount(Math.abs(diff))}
                  </dd>
                </div>
              </dl>
            </li>
          )
        })}
      </ul>
      <p>{t('hint')}</p>
    </details>
  )
}
