'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { ChevronRight } from 'lucide-react'
import type { SimulationResults } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'

const PreviewBudgetDetails = dynamic(() =>
  import('@/components/plans/BudgetSnapshot').then((m) => m.BudgetSnapshot)
)

/** One preview, including its own sample size, goal and real budget.
 * A pending edit keeps the old figures together but cannot open older details. */
export function PreviewBudget({
  results,
  pending,
}: {
  results: SimulationResults
  pending: boolean
}) {
  const report = useTranslations('workspace.budgetResult')
  const t = useTranslations('setup.liveResult')
  const money = useMoney()
  const locale = useLocale()
  const format = useFormatter()
  const [inspecting, inspect] = useState<{
    result: SimulationResults
    trigger: HTMLButtonElement
  } | null>(null)
  const budget = reportedBudget(results)
  if (!budget) return null
  const minimum = results.params.lifestyleFloorMonthlyReal > 0
  const rate = formatSimulationRate(budget.rate, locale)
  const count = report('count', {
    held: format.number(budget.held),
    paths: format.number(budget.paths),
  })
  const amount = report('amount', { amount: money.full(budget.target, { cents: 'auto' }) })
  return (
    <>
      <button
        className="setup-budget"
        type="button"
        data-testid="setup-budget"
        disabled={pending}
        aria-haspopup="dialog"
        onClick={(event) => inspect({ result: results, trigger: event.currentTarget })}
      >
        <span>
          <strong className="setup-budget-full">{report(minimum ? 'minimum' : 'budget')}</strong>
          <strong className="setup-budget-compact">
            {t(minimum ? 'minimumShort' : 'budgetShort')}
          </strong>
          <ChevronRight size={14} aria-hidden="true" />
        </span>
        <span>
          <b>{rate}</b>
          <span aria-hidden="true">{count}</span>
          <span className="sr-only">
            {count} · {amount}
            <span className="setup-budget-compact"> · {t('everyYear')}</span>
          </span>
        </span>
      </button>
      {!pending && inspecting?.result === results && (
        <PreviewBudgetDetails
          results={results}
          trigger={inspecting.trigger}
          close={() => inspect(null)}
        />
      )}
    </>
  )
}
