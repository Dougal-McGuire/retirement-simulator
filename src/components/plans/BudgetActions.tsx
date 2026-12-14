'use client'

import { ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useWorkspaceUiStore } from '@/components/workspace/useWorkspaceUiStore'
import { useMoney } from '@/lib/hooks/useMoney'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { BASE_STORE_KEY, storageKey } from '@/lib/stores/persistenceKey'

/** One tested amount, two independent decisions. A fixed-budget trial never
 * updates the plan minimum, the current strategy or the comparison draft. */
export function BudgetActions({
  amount,
  adopt,
}: {
  amount: number
  adopt?: (amount: number) => void
}) {
  const t = useTranslations('withdrawalPlanner.compare')
  const money = useMoney()
  const planId = useSimulationStore((s) => s.activePlanId)
  const label = money.full(amount, { cents: 'auto' })
  const monthly = t('perMonth', { amount: label })
  return (
    <div className="ws-budget-actions">
      <strong>{monthly}</strong>
      {adopt && (
        <button
          type="button"
          className="ws-text-link"
          data-testid="strategy-budget-adopt"
          onClick={() => adopt(amount)}
        >
          <span>
            {t('asMinimum')}
            <span className="sr-only"> {monthly}</span>
          </span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        className="ws-text-link"
        data-testid="strategy-budget-ages"
        onClick={() =>
          useWorkspaceUiStore.setState({
            withdrawalTab: 'age',
            ageBudgetRequest: { scope: `${storageKey(BASE_STORE_KEY)}:${planId}`, amount },
          })
        }
      >
        <span>
          {t('checkAges')}
          <span className="sr-only"> {monthly}</span>
        </span>
        <ArrowRight size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
