'use client'

import { useFormatter, useTranslations } from 'next-intl'
import type { CashFlow, SimulationParams } from '@/types'
import type { FlowIdentity } from '@/lib/simulation/draftChanges'
import { useAssumptionValueFormatter } from '@/components/plans/useAssumptionFormat'
import { useMoney } from '@/lib/hooks/useMoney'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { flowWindowLabel, monthFormatter } from '@/lib/plans/flowWindow'
import { isCashFlowEnabled } from '@/lib/simulation/cashFlows'
import type { FieldChange } from '@/lib/simulation/draftChanges'

/** One description on each side of a choice, in the same units as the editor. */
export function useSettingValues() {
  const format = useFormatter()
  const t = useTranslations('workspace.changes')
  const tu = useTranslations('workspace.units')
  const tr = useTranslations('workspace.recover')
  const tf = useTranslations('setup.cashFlows')
  const ts = useTranslations('plans.comparison.flowSwitch')
  const money = useMoney()
  const formatValue = useAssumptionValueFormatter()
  const currency = (n: number) => money.full(n, { cents: 'auto' })
  const name = (item: FlowIdentity) => cashFlowDisplayName(item, (key) => tf(`defaults.${key}`))
  const percent = (n: number) => format.number(n, { style: 'percent', maximumFractionDigits: 5 })
  const fieldLabel = (change: FieldChange) => t(`fields.${change.key}`)

  function field(change: FieldChange, value: FieldChange['to']) {
    if (typeof value === 'number') {
      if (change.kind === 'currency') return currency(value)
      if (change.kind === 'rate') return percent(value)
      if (change.kind === 'percentPoints') return percent(value / 100)
    }
    return formatValue(value, change.kind)
  }

  function flow(
    item: CashFlow | undefined,
    other: CashFlow | undefined,
    plan: SimulationParams,
    includeSwitch = true
  ): string[] {
    if (!item) return [ts('absent')]
    const rows = [tu(item.frequency, { amount: currency(item.amount) })]
    const planDefault = tr('default')
    if (other && name(item) !== name(other)) rows.push(name(item))
    if (!other || item.kind !== other.kind) rows.push(tf(`kind.${item.kind}`))
    if (includeSwitch && (!isCashFlowEnabled(item) || (other && !isCashFlowEnabled(other))))
      rows.push(ts(isCashFlowEnabled(item) ? 'on' : 'off'))
    if (
      !other ||
      item.startAge !== other.startAge ||
      item.endAge !== other.endAge ||
      item.startDate !== other.startDate ||
      item.frequency !== other.frequency
    ) {
      const window = flowWindowLabel(item, plan, tf, { formatMonth: monthFormatter(format) })
      rows.push(
        item.kind === 'pension' && item.startAge === undefined
          ? `${window} (${planDefault})`
          : window
      )
    }
    if (item.inflationLinked !== other?.inflationLinked) {
      const linked = item.inflationLinked ?? item.kind !== 'pension'
      rows.push(tf(linked ? 'fields.inflationLinked' : 'fields.nominalTag'))
    }
    if (item.growthRate !== other?.growthRate)
      rows.push(tr('growth', { rate: percent(item.growthRate ?? 0) }))
    if (item.kind === 'income' && item.taxTreatment !== other?.taxTreatment)
      rows.push(tf(`fields.taxTreatmentOptions.${item.taxTreatment ?? 'none'}`))
    if (item.kind === 'pension') {
      if (item.pensionTaxMode !== other?.pensionTaxMode)
        rows.push(tf(`fields.pensionTaxModeOptions.${item.pensionTaxMode ?? 'share'}`))
      if (item.taxablePortion !== other?.taxablePortion)
        rows.push(
          tr('taxable', {
            rate: item.taxablePortion === undefined ? planDefault : percent(item.taxablePortion),
          })
        )
      if (item.insuranceRate !== other?.insuranceRate)
        rows.push(tr('insurance', { rate: percent(item.insuranceRate ?? 0) }))
    }
    if (item.note !== other?.note) rows.push(item.note || tr('noNote'))
    return rows
  }
  return { field, fieldLabel, flow, name }
}
