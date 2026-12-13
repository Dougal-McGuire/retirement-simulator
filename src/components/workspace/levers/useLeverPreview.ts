'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import type { ScenarioId } from '@/lib/simulation/planInsights'
import { isLifetimeExpenseFlow } from '@/lib/simulation/cashFlows'
import { calculateCombinedExpenses } from '@/lib/simulation/engine'
import { useMoney } from '@/lib/hooks/useMoney'

/** Individual and combined previews describe the same changes, including
 * annual rounding, limited horizons and scheduled payments. */
export function useLeverPreview() {
  const t = useTranslations('planDashboard.scenarios')
  const tl = useTranslations('workspace.levers')
  const formatCurrency = useMoney().full
  return useMemo(() => {
    const nameOf = (id: ScenarioId, before?: number, after?: number) => {
      if (id === 'laterRetirement' && before !== undefined && after !== undefined) {
        if (after === before + 1) return tl('oneYearLater')
        if (after <= before) return tl('later')
      }
      return t(`items.${id}.name`)
    }

    // Read the scenario itself so rounding, a short horizon and any scheduled
    // spending are reflected in exactly what the reader will apply.
    const previewOf = (id: ScenarioId, base: SimulationParams, next: SimulationParams) => {
      if (id === 'laterRetirement') {
        const after = next.retirementAge
        return after > base.retirementAge
          ? { text: tl('agePreview', { before: base.retirementAge, after }), enabled: true }
          : { text: tl('ageLimit'), enabled: false }
      }
      if (id === 'moreSavings') {
        const after = next.annualSavings
        return after > base.annualSavings
          ? {
              text: tl('savingsPreview', {
                before: formatCurrency(base.annualSavings),
                after: formatCurrency(after),
              }),
              enabled: true,
            }
          : { text: tl('noSavingsChange'), enabled: false }
      }
      const before = calculateCombinedExpenses(base.customExpenses).combinedMonthly
      const after = calculateCombinedExpenses(next.customExpenses).combinedMonthly
      const scheduled =
        next.cashFlows?.filter(
          (flow, index) =>
            !isLifetimeExpenseFlow(flow) && flow.amount !== base.cashFlows?.[index]?.amount
        ).length ?? 0
      const changes = []
      if (after !== before)
        changes.push(
          tl('spendingPreview', { before: formatCurrency(before), after: formatCurrency(after) })
        )
      if (scheduled) changes.push(tl('scheduledPreview', { count: scheduled }))
      return { text: changes.join(' · ') || tl('noSpendingChange'), enabled: changes.length > 0 }
    }

    return { nameOf, previewOf }
  }, [formatCurrency, t, tl])
}
