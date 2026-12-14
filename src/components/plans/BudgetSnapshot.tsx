'use client'

import { useMemo } from 'react'
import { StrategyBreakdown } from '@/components/plans/StrategyBreakdown'
import type { SimulationResults } from '@/types'
import { summarizeComparison } from '@/lib/simulation/strategyComparison'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'
import '@/components/workspace/sections/shortfallDetails.css'

export function BudgetSnapshot({
  results,
  trigger,
  close,
  planName,
}: {
  planName?: string
  results: SimulationResults
  trigger: HTMLButtonElement | null
  close: () => void
}) {
  const outcome = useMemo(
    () => ({ ...summarizeComparison(results), budget: reportedBudget(results) }),
    [results]
  )
  if (!outcome.budget) return null
  const { params } = results
  const rule = params.withdrawalStrategy
  const restoreFocus = () => {
    const focused = document.activeElement
    if (!focused || focused === document.body) trigger?.focus()
  }
  return (
    <StrategyBreakdown
      planName={planName}
      initialAge={null}
      outcomes={{ [rule]: outcome }}
      request={{ rule, restoreFocus }}
      params={params}
      target={outcome.budget.target}
      standalone
      editing={false}
      close={close}
    />
  )
}
