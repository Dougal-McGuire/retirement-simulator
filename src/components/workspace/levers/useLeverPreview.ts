'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import type { ScenarioId } from '@/lib/simulation/planInsights'
import { expenseChanges } from '@/lib/insights/expenseChanges'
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
              text: tl('annualPreview', {
                before: formatCurrency(base.annualSavings),
                after: formatCurrency(after),
              }),
              enabled: true,
            }
          : { text: tl('noSavingsChange'), enabled: false }
      }
      const before = calculateCombinedExpenses(base.customExpenses)
      const after = calculateCombinedExpenses(next.customExpenses)
      const scheduled = expenseChanges(base, next).filter(
        ({ flow }) => !isLifetimeExpenseFlow(flow)
      ).length
      const changes = []
      if (after.combinedMonthly !== before.combinedMonthly) {
        // With individual bills selected, a full year's saving can disappear
        // in monthly rounding. Use the shortest pair that shows the change.
        const cents = Math.round(before.combinedMonthly) === Math.round(after.combinedMonthly)
        const from = formatCurrency(before.combinedMonthly, { cents })
        const to = formatCurrency(after.combinedMonthly, { cents })
        changes.push(
          from !== to
            ? tl('spendingPreview', { before: from, after: to })
            : tl('annualPreview', {
                before: formatCurrency(before.combinedAnnual, { cents: true }),
                after: formatCurrency(after.combinedAnnual, { cents: true }),
              })
        )
      }
      if (scheduled) changes.push(tl('scheduledPreview', { count: scheduled }))
      return { text: changes.join(' · ') || tl('noSpendingChange'), enabled: changes.length > 0 }
    }

    return { nameOf, previewOf }
  }, [formatCurrency, t, tl])
}
