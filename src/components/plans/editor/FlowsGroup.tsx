'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { CashFlowList } from '@/components/forms/fields/CashFlowList'
import { useYearSelection } from '@/components/workspace/YearStepper'
import { useWorkspace, useWorkspaceInternals } from '@/components/workspace/WorkspaceProvider'
import { buildCashFlowTemplates } from '@/components/forms/fields/cashFlowTemplates'
import type { CashFlow } from '@/types'
import { hasLifetimeExpenseShape, isCashFlowEnabled } from '@/lib/simulation/cashFlows'
import { pensionAtStart } from '@/lib/insights/planTiming'
import { calculateCombinedExpenses, taxContext } from '@/lib/simulation/engine'
import { useActivePlanId, useSimulationParams, useUpdateParams } from '@/lib/stores/simulationStore'
import { PanelGroupBody, useEditorFormat } from './shared'

/** Panel `flows`: Einnahmen & Ausgaben. */
export function FlowsGroup() {
  const t = useTranslations('planEditor')
  const tSetup = useTranslations('setup')
  const params = useSimulationParams()
  const planId = useActivePlanId()
  const updateParams = useUpdateParams()
  const { setSelection } = useYearSelection()
  const { scrollToSection } = useWorkspace()
  const { focusRequest } = useWorkspaceInternals()
  const { formatCurrency } = useEditorFormat()

  const expenses = params.customExpenses ?? []
  const combined = useMemo(() => calculateCombinedExpenses(expenses), [expenses])
  const cashFlows = params.cashFlows ?? []
  // Every figure counts switched-on flows only; what is switched off is named
  // next to the figure it would otherwise be part of.
  const offCount = (matches: (flow: CashFlow) => boolean) =>
    cashFlows.filter((flow) => !isCashFlowEnabled(flow) && matches(flow)).length
  const withOff = (hint: string, count: number) =>
    count > 0 ? `${hint} · ${t('summary.switchedOff', { count })}` : hint
  const monthlyOff = offCount(
    (flow) => hasLifetimeExpenseShape(flow) && flow.frequency === 'monthly'
  )
  const annualOff = offCount((flow) => hasLifetimeExpenseShape(flow) && flow.frequency === 'annual')
  const pensionsOff = offCount((flow) => flow.kind === 'pension')
  const pension = pensionAtStart(params)
  // Distinguish how many entries the reader enabled from how many actually
  // contribute to the amount for this year.
  const pensionsOn = cashFlows.filter(
    (flow) => flow.kind === 'pension' && isCashFlowEnabled(flow)
  ).length
  const pensionHint =
    pension && pension.count < pensionsOn
      ? t('summary.partialPensionsHint', { count: pension.count, total: pensionsOn })
      : t('summary.pensionsHint', { count: pension?.count ?? 0 })

  const cashFlowTemplates = useMemo(
    () =>
      buildCashFlowTemplates((key) => tSetup(`cashFlows.templates.items.${key}`), {
        currentAge: params.currentAge,
        retirementAge: params.retirementAge,
        legalRetirementAge: params.legalRetirementAge,
        endAge: params.endAge,
      }),
    [tSetup, params.currentAge, params.retirementAge, params.legalRetirementAge, params.endAge]
  )

  return (
    <PanelGroupBody
      id="plan-editor-expenses"
      stats={[
        {
          label: t('summary.monthlyTotal'),
          value: formatCurrency(combined.totalMonthly),
          hint: withOff(
            t('summary.expenseCount', {
              count: expenses.filter((entry) => entry.interval === 'monthly').length,
            }),
            monthlyOff
          ),
        },
        {
          label: t('summary.annualExtras'),
          value: formatCurrency(combined.totalAnnual),
          hint: withOff(
            t('summary.expenseCount', {
              count: expenses.filter((entry) => entry.interval === 'annual').length,
            }),
            annualOff
          ),
        },
        {
          label: pension ? t('summary.pensions', { age: pension.age }) : t('summary.pensionLabel'),
          value: pension ? formatCurrency(pension.monthly) : '–',
          hint: withOff(pensionHint, pensionsOff),
        },
      ]}
    >
      <CashFlowList
        key={planId}
        reveal={focusRequest?.group === 'flows' ? focusRequest : undefined}
        flows={cashFlows}
        currentAge={params.currentAge}
        retirementAge={params.retirementAge}
        legalRetirementAge={params.legalRetirementAge}
        endAge={params.endAge}
        tax={taxContext(params)}
        templates={cashFlowTemplates}
        onInspectYear={(age) => {
          setSelection(age)
          scrollToSection('cashflow', { focus: true })
        }}
        onChange={(next) => updateParams({ cashFlows: next })}
      />
    </PanelGroupBody>
  )
}
