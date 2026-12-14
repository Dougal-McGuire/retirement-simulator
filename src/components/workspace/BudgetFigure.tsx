'use client'

import { ChevronRight } from 'lucide-react'
import { useLocale, useFormatter, useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'
import { budgetIntent, useDraftReview } from './DraftReviewProvider'

export function BudgetFigure({ results, stale }: { results: SimulationResults; stale: boolean }) {
  const t = useTranslations('workspace.budgetResult')
  const locale = useLocale()
  const format = useFormatter()
  const money = useMoney()
  const { open, keepAmountFocus } = useDraftReview()
  const budget = reportedBudget(results)
  if (!budget) return null
  const { held, paths, rate, target } = budget
  return (
    <button
      type="button"
      data-testid="result-budget"
      className="ws-budget-result"
      aria-haspopup="dialog"
      {...budgetIntent}
      disabled={stale}
      onMouseDown={keepAmountFocus}
      onClick={(event) => open(event.currentTarget, undefined, 'budget')}
    >
      <strong>{t(results.params.lifestyleFloorMonthlyReal ? 'minimum' : 'budget')}</strong>
      <b>
        {formatSimulationRate(rate, locale)}{' '}
        <span>{t('count', { held: format.number(held), paths: format.number(paths) })}</span>
      </b>
      <span>{t('amount', { amount: money.full(target, { cents: 'auto' }) })}</span>
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  )
}
