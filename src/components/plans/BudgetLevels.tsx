'use client'

import { useRef, useState } from 'react'
import { ArrowRight, ChevronDown, Search } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import {
  Dialog,
  DialogContent,
  DialogTrigger,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useMoney } from '@/lib/hooks/useMoney'
import type { WithdrawalStrategy } from '@/types'
import type { StrategyOutcomes } from './useStrategyComparison'
import './budget-levels.css'

interface Props {
  active: WithdrawalStrategy
  rules: readonly WithdrawalStrategy[]
  outcomes: StrategyOutcomes
  target: number
  pending: boolean
  test: (amount: number) => void
}

export function BudgetLevels({ active, rules, outcomes, target, pending, test }: Props) {
  const t = useTranslations('withdrawalPlanner.compare.levels')
  const compare = useTranslations('withdrawalPlanner.compare')
  const label = useTranslations('parameterControls.fields.withdrawalStrategy.options')
  const money = useMoney()
  const format = useFormatter()
  const [open, setOpen] = useState(false)
  const [share, setShare] = useState(90)
  const title = useRef<HTMLHeadingElement>(null)
  const selected = useRef<number | null>(null)
  const options = outcomes[active]?.budget?.levels
  const rows = rules.flatMap((rule) => {
    const budget = outcomes[rule]?.budget
    if (!budget || budget.target !== target) return []
    const level = budget.levels?.find((row) => row.percent === share)
    return level ? [{ rule, ...level, paths: budget.paths }] : []
  })
  const largest = Math.max(0, ...rows.map((row) => row.cents))
  const ready = options && rows.length === rules.length
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          className="ws-find-budget"
          type="button"
          disabled={!ready}
          data-testid="strategy-find-budget"
        >
          <Search size={15} aria-hidden="true" />
          {t('find')}
        </button>
      </DialogTrigger>
      <DialogContent
        data-testid="budget-levels"
        className="rule-inspector budget-levels bg-card"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          title.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          const amount = selected.current
          if (amount === null) return
          selected.current = null
          event.preventDefault()
          test(amount)
        }}
      >
        <DialogHeader>
          <DialogTitle tabIndex={-1} ref={title}>
            {t('title')}
          </DialogTitle>
          <DialogDescription>{t('headline')}</DialogDescription>
          <label className="rule-choice">
            <span aria-hidden="true">{t('least', { percent: share })}</span>
            <select
              value={share}
              data-testid="budget-share"
              aria-label={t('choice')}
              onChange={(event) => setShare(Number(event.target.value))}
            >
              {options?.map(({ percent }) => (
                <option key={percent} value={percent}>
                  {t('least', { percent })}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" size={16} />
          </label>
        </DialogHeader>
        <div
          className="rule-content"
          data-pending={pending || undefined}
          role="region"
          aria-label={t('title')}
          tabIndex={0}
        >
          <p className="rule-explainer" data-testid={pending ? 'level-pending' : undefined}>
            {t(pending ? 'pending' : 'note')}
          </p>
          <table role="table" aria-label={t('least', { percent: share })}>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">
                  {compare('columns.strategy')}
                </th>
                <th role="columnheader" scope="col">
                  {t('held')}
                </th>
                <th role="columnheader" scope="col">
                  {t('amount')}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {rows.map(({ rule, paths, held, cents }) => {
                const name = label(`${rule}.label`)
                const amount = money.withCents(cents / 100)
                return (
                  <tr
                    role="row"
                    key={rule}
                    data-testid={`level-${rule}`}
                    data-active={rule === active || undefined}
                  >
                    <th role="rowheader" scope="row">
                      {name}
                      {rule === active && <small>{compare('active')}</small>}
                    </th>
                    <td role="cell">
                      {cents === 0
                        ? compare('none')
                        : compare('count', {
                            held: format.number(held),
                            paths: format.number(paths),
                          })}
                    </td>
                    <td role="cell">
                      {cents <= 0 ? (
                        <span className="budget-empty">{t('zero')}</span>
                      ) : pending ? (
                        <strong>{amount}</strong>
                      ) : (
                        <button
                          type="button"
                          aria-label={t('action', { amount, rule: name })}
                          onClick={() => {
                            selected.current = cents / 100
                            setOpen(false)
                          }}
                        >
                          {amount}
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                      )}
                      {cents > 0 && largest > 0 && (
                        <span className="budget-level-track" aria-hidden="true">
                          <i style={{ width: `${(100 * cents) / largest}%` }} />
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="rule-explainer">{t('definition')}</p>
        </div>
        <DialogFooter>
          <button className="workspace-button" type="button" onClick={() => setOpen(false)}>
            {t('close')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
