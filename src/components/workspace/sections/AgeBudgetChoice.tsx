'use client'

import { useLayoutEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import { revealWorkspaceRegion } from '../workspaceNav'

/** A previous trial might have an amount that is still being typed.
 * Wait for a decision, even if it cannot be parsed. */
export function AgeBudgetChoice({
  amount,
  previous,
  keep,
  replace,
}: {
  amount: number
  previous: number | null
  keep: () => void
  replace: () => void
}) {
  const t = useTranslations('workspace.agePlanner.transfer')
  const money = useMoney()
  // A rounded month can hide two different annual budgets.
  const display = (value: number) => money.full(value, { cents: 'auto' })
  const monthly = display(amount)
  const sameMonth = previous !== null && display(previous) === monthly
  const annual = (value: number) => display(Math.round(value * 1200) / 100)
  const choice = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = choice.current
    if (!el) return
    el.focus({ preventScroll: true })
    revealWorkspaceRegion(el)
  }, [amount])
  return (
    <div
      ref={choice}
      data-testid="age-budget-choice"
      className="ws-age-budget-choice"
      role="group"
      tabIndex={-1}
      aria-labelledby="age-budget-question"
      aria-describedby="age-budget-detail"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        keep()
      }}
    >
      <strong id="age-budget-question">
        {sameMonth ? t('yearTitle', { amount: annual(amount) }) : t('title', { amount: monthly })}
      </strong>
      <p id="age-budget-detail">
        {previous === null
          ? t('unfinished')
          : sameMonth
            ? t('yearDetail', { amount: annual(previous), monthly })
            : t('earlier', { amount: display(previous) })}
      </p>
      <button
        type="button"
        className="workspace-button"
        data-testid="age-budget-keep"
        onClick={keep}
      >
        {t('keep')}
      </button>
      <button
        type="button"
        className="workspace-button workspace-button-primary"
        data-testid="age-budget-replace"
        onClick={replace}
      >
        {t('use')}
      </button>
    </div>
  )
}
