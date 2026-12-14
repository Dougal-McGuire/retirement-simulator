'use client'

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  nextStrategyOrder,
  strategyOrders,
  type StrategyMetric,
  type StrategyOrder,
} from '@/lib/simulation/strategyOrder'

type OrderProps = {
  columns: readonly StrategyMetric[]
  heading: (column: StrategyMetric, short?: boolean) => string
  ready: boolean
  order: StrategyOrder | null
  onOrder: (order: StrategyOrder | null) => void
}

function marker(order: StrategyOrder | null) {
  const Arrow = order?.direction === 'ascending' ? ArrowUp : order ? ArrowDown : ArrowUpDown
  return <Arrow size={14} aria-hidden="true" />
}

function optionValue({ by, direction }: StrategyOrder) {
  return `${by}:${direction}`
}

/** A native picker reaches every metric even when the narrow table puts
 * some figures under the row, where their column headers are hidden. */
function StrategyOrderPicker({ columns, heading, order, onOrder }: OrderProps) {
  const t = useTranslations('withdrawalPlanner.compare')
  const options = columns.flatMap(strategyOrders)
  // Two numeric headers remain visible on phones. Only replace the first
  // heading with the active key when its own heading is hidden.
  const second = columns.includes('monthly') ? 'monthly' : 'held'
  const secondary = order && order.by !== 'success' && order.by !== second
  return (
    <th scope="col" role="columnheader" aria-label={t('columns.strategy')}>
      <label className="ws-strategy-order" data-ordered={secondary || undefined}>
        <span className="ws-strategy-order-title" aria-hidden="true">
          {marker(null)}
          {t('columns.strategy')}
        </span>
        {secondary && (
          <span
            className="ws-strategy-order-key"
            data-testid="strategy-order-label"
            aria-hidden="true"
          >
            {marker(order)}
            {t(`order.short.${order.by}`)}
          </span>
        )}
        <select
          data-testid="strategy-order"
          aria-label={t('order.choose')}
          title={t('order.choose')}
          value={order ? optionValue(order) : 'original'}
          onChange={(event) =>
            onOrder(options.find((item) => optionValue(item) === event.currentTarget.value) ?? null)
          }
        >
          <option value="original">{t('order.original')}</option>
          {options.map((item) => (
            <option key={optionValue(item)} value={optionValue(item)}>
              {t(`order.${item.direction}`, { name: heading(item.by) })}
            </option>
          ))}
        </select>
      </label>
    </th>
  )
}

export function StrategyHeaders(props: OrderProps) {
  const { columns, heading, order, onOrder } = props
  const t = useTranslations('withdrawalPlanner.compare')
  return (
    <>
      <StrategyOrderPicker {...props} />
      {columns.map((column) => {
        const current = order?.by === column ? order : null
        const next = nextStrategyOrder(current, column)
        const label = heading(column)
        const action = next ? t(`order.${next.direction}`, { name: label }) : t('order.original')
        return (
          <th
            key={column}
            scope="col"
            role="columnheader"
            data-column={column}
            aria-label={label}
            aria-sort={props.ready ? current?.direction : undefined}
          >
            <button
              type="button"
              className="ws-strategy-sort"
              data-testid={`strategy-sort-${column}`}
              title={action}
              aria-description={action}
              onClick={() => onOrder(next)}
            >
              {column === 'success' ? (
                <>
                  <span className="ws-strategy-success-title">{label}</span>
                  <span className="ws-strategy-success-short">{heading('success', true)}</span>
                </>
              ) : (
                <span>{label}</span>
              )}
              {marker(current)}
            </button>
          </th>
        )
      })}
    </>
  )
}
