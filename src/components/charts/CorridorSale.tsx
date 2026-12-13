'use client'

import { useId } from 'react'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { SaleProceeds } from '@/lib/insights/saleProceeds'
import { useMoney } from '@/lib/hooks/useMoney'

/** These are means of the year's ledger entries, in the same euros as the plot. */
export function CorridorSale({
  sale,
  age,
  wide,
}: {
  sale: SaleProceeds
  age: number
  wide: boolean
}) {
  const t = useTranslations('withdrawalPlanner.sale')
  const description = useId()
  const money = useMoney()
  const brief = (annual: number) => {
    const amount = annual / 12
    if (amount > 0 && amount < 1) return money.withCents(amount)
    return amount >= 99999.5 ? money.compact(amount) : money.full(amount)
  }
  return (
    <details
      className="ws-corridor-sale"
      data-testid="corridor-sale"
      data-wide={wide || undefined}
      onToggle={({ currentTarget }) => {
        if (currentTarget.open && currentTarget.closest('.ws-chart-dialog'))
          currentTarget.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.open = false
        event.currentTarget.querySelector('summary')?.focus({ preventScroll: true })
      }}
    >
      <summary>
        <span className="ws-sale-heading">{t('heading', { age })}</span>
        <span className="ws-sale-amount">
          <span>{t('from')}</span>
          <strong data-testid="corridor-sale-gross">{brief(sale.gross)}</strong>
        </span>
        <ArrowRight size={14} aria-hidden="true" />
        <span className="ws-sale-amount">
          <span>{t('to')}</span>
          <strong data-testid="corridor-sale-net">{brief(sale.net)}</strong>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <table aria-label={t('heading', { age })} aria-describedby={description}>
        <thead>
          <tr role="row">
            <th scope="col" role="columnheader">
              {t('average')}
            </th>
            <th scope="col" role="columnheader">
              {t('month')}
            </th>
            <th scope="col" role="columnheader">
              {t('year')}
            </th>
          </tr>
        </thead>
        <tbody>
          {(['gross', 'tax', 'net'] as const).map((key) => (
            <tr role="row" key={key}>
              <th scope="row" role="rowheader">
                {t(key)}
              </th>
              <td role="cell" data-testid={`corridor-sale-${key}-month`}>
                {money.withCents(sale[key] / 12)}
              </td>
              <td role="cell" data-testid={`corridor-sale-${key}-year`}>
                {money.withCents(sale[key])}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p id={description}>{t('explain')}</p>
    </details>
  )
}
