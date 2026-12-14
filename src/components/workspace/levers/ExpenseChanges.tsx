'use client'

import { useId, type MouseEventHandler } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown, Check } from 'lucide-react'
import type { SimulationParams } from '@/types'
import { expenseChanges } from '@/lib/insights/expenseChanges'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { flowWindowLabel } from '@/lib/plans/flowWindow'
import { useMoney } from '@/lib/hooks/useMoney'

interface SpendingSelection {
  percent: number
  kept: readonly string[]
  onKeep: (ids: string[]) => void
}

export function ExpenseChanges({
  base,
  proposal,
  onMouseDown,
  selection,
}: {
  base: SimulationParams
  proposal: SimulationParams
  onMouseDown?: MouseEventHandler<HTMLElement>
  selection?: SpendingSelection
}) {
  const t = useTranslations('workspace.levers.expenses')
  const tf = useTranslations('setup.cashFlows')
  const money = useMoney()
  const prefix = useId()
  const amount = (value: number) => money.full(value, { cents: 'auto' })
  const rows = expenseChanges(base, proposal)
  if (!rows.length) return null
  const kept = new Set(selection?.kept)
  const count = rows.filter(({ flow }) => !kept.has(flow.id)).length
  const edited = count < rows.length
  return (
    <details className="ws-spending-changes" data-testid="spending-changes">
      <summary onMouseDown={onMouseDown}>
        <span>
          {selection ? (
            t('edited', { count, total: rows.length })
          ) : (
            <>
              {t('title')} ({rows.length})
            </>
          )}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      {selection && (
        <div className="ws-spending-select">
          <span>{t('instruction', { percent: selection.percent })}</span>
          <button
            type="button"
            onClick={() => selection.onKeep(edited ? [] : rows.map(({ flow }) => flow.id))}
            data-testid="spending-select-all"
          >
            {t(edited ? 'all' : 'none')}
          </button>
        </div>
      )}
      <ul>
        {rows.map(({ flow, next }, i) => {
          const keep = kept.has(flow.id)
          const proposed = keep ? flow.amount : next
          const diff = proposed - flow.amount
          const name = cashFlowDisplayName(flow, (key) => tf(`defaults.${key}`))
          const period = `${prefix}-period-${i}`
          const values = `${prefix}-values-${i}`
          const item = (
            <span className="ws-spending-name">
              <strong>{name}</strong>
              <span id={period}>
                {flowWindowLabel(flow, base, tf)} · {tf(`frequency.${flow.frequency}`)}
              </span>
            </span>
          )
          return (
            <li key={flow.id} data-expense={flow.id} data-kept={keep || undefined}>
              {selection ? (
                <label>
                  <span className="ws-combine-box">
                    <input
                      type="checkbox"
                      checked={!keep}
                      aria-label={t('reduce', { name, percent: selection.percent })}
                      aria-describedby={`${period} ${values}`}
                      onChange={(event) =>
                        selection.onKeep(
                          event.currentTarget.checked
                            ? selection.kept.filter((id) => id !== flow.id)
                            : [...selection.kept, flow.id]
                        )
                      }
                    />
                    <Check size={14} strokeWidth={3} aria-hidden="true" />
                  </span>
                  {item}
                </label>
              ) : (
                item
              )}
              <dl id={values}>
                <div>
                  <dt>{t('current')}</dt>
                  <dd>{amount(flow.amount)}</dd>
                </div>
                <div>
                  <dt>{t('next')}</dt>
                  <dd>{amount(proposed)}</dd>
                </div>
                <div>
                  <dt>{t('change')}</dt>
                  <dd>
                    {diff === 0 ? (
                      money.signed(0)
                    ) : (
                      <>
                        {diff < 0 ? '−' : '+'}
                        {amount(Math.abs(diff))}
                      </>
                    )}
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
