'use client'

import { useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { dependableSpending } from '@/lib/simulation/budgetBreakdown'

/** The sentence that belongs to the success rate: what a weak path still
 * leaves for everyday spending, against the amount the plan asks for. */
export function DependableSpending({ results }: { results: SimulationResults }) {
  const t = useTranslations('workspace.dependable')
  const money = useMoney()
  const spending = dependableSpending(
    results.shortfallDetails,
    results.params.lifestyleFloorMonthlyReal
  )
  if (!spending) return null
  const { amount, target, met, minimum } = spending
  const key = met ? 'met' : 'cut'
  return (
    <p className="ws-dependable" data-testid="dependable-spending" data-met={met || undefined}>
      {t.rich(minimum ? `${key}Minimum` : key, {
        amount: money.full(amount),
        target: money.full(target),
        b: (chunks) => <strong>{chunks}</strong>,
      })}
    </p>
  )
}
