import { ChartColumn } from 'lucide-react'
import type { WithdrawalStrategy } from '@/types'
import type { ReactNode } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import { isBestValue, type StrategyOutcomeMetrics } from '@/lib/simulation/spendingCorridor'
import type { BudgetResult } from '@/lib/simulation/strategyComparison'

export const overviewColumns = ['success', 'held', 'monthly', 'lifetimeSpending'] as const
export const spendingColumns = [
  'success',
  'monthly',
  'lifetimeSpending',
  'floor',
  'volatility',
] as const
export const budgetColumns = ['success', 'held', 'gap', 'firstGap', 'duration'] as const
type Column = (typeof spendingColumns)[number] | (typeof budgetColumns)[number]

interface InspectRule {
  rule: WithdrawalStrategy
  label: string
  open: (button: HTMLButtonElement, detail: RuleDetail) => void
}

const actionLabels = {
  inspect: 'inspect.open',
  monthly: 'inspect.monthlyOpen',
  breakdown: 'breakdown.open',
} as const

export type RuleDetail = keyof typeof actionLabels

function FigureAction({
  kind,
  action,
  children,
}: {
  kind: RuleDetail
  action?: InspectRule
  children: ReactNode
}) {
  const t = useTranslations('withdrawalPlanner.compare')
  if (!action) return children
  const label = t(actionLabels[kind], { rule: action.label })
  return (
    <button
      type="button"
      className="ws-rule-open"
      aria-haspopup="dialog"
      title={label}
      data-testid={`strategy-${kind}-${action.rule}`}
      onClick={(event) => action.open(event.currentTarget, kind)}
    >
      <span className="sr-only">{label} </span>
      {children}
    </button>
  )
}

function Rate({
  value,
  children,
  action,
  kind,
}: {
  value: number
  children: ReactNode
  action?: InspectRule
  kind: 'inspect' | 'breakdown'
}) {
  const locale = useLocale()
  return (
    <FigureAction kind={kind} action={action}>
      <strong>
        {action && kind === 'inspect' && <ChartColumn aria-hidden="true" size={14} />}
        {formatSimulationRate(value, locale)}
      </strong>
      <span className="ws-strategy-track" aria-hidden="true">
        <span style={{ width: value + '%' }} />
      </span>
      {children && <small>{children}</small>}
    </FigureAction>
  )
}

interface FigureProps {
  inspect?: InspectRule
  breakdown?: InspectRule
  columns: readonly Column[]
  heading: (column: Column) => string
  row?: StrategyOutcomeMetrics
  reference?: StrategyOutcomeMetrics
  budget: BudgetResult | null
  best: { success: number | null; held: number | null }
  scale: number
  failed: boolean
}

export function StrategyFigures({
  columns,
  inspect,
  breakdown,
  heading,
  row,
  reference,
  budget,
  best,
  scale,
  failed,
}: FigureProps) {
  const t = useTranslations('withdrawalPlanner.compare')
  const rateChange = useTranslations('simulationCompact.compare.rateChange')
  const locale = useLocale()
  const format = useFormatter()
  const money = useMoney()
  const position = (value: number) => (value / scale) * 100 + '%'
  const valueFor = (column: Column) => {
    if (!row) return null
    switch (column) {
      case 'success':
        return (
          <Rate value={row.successRate} kind="inspect" action={inspect}>
            {reference &&
              formatSimulationRateDelta(
                row.successRate - reference.successRate,
                locale,
                rateChange
              )}
          </Rate>
        )
      case 'monthly':
        return (
          <FigureAction kind="monthly" action={inspect}>
            <span className="ws-strategy-monthly">
              <strong>{money.full(row.typicalMedianMonthly)}</strong>
              {reference && (
                <small>
                  <span className="sr-only">{t('inspect.change')} </span>
                  {money.signed(
                    Math.round(row.typicalMedianMonthly) -
                      Math.round(reference.typicalMedianMonthly)
                  )}
                </small>
              )}
            </span>
            <span className="ws-strategy-track" aria-hidden="true">
              <span
                style={{
                  left: position(row.typicalRangeP10),
                  width: position(row.typicalRangeP90 - row.typicalRangeP10),
                }}
              />
              <i style={{ left: position(row.typicalMedianMonthly) }} />
            </span>
            <small className="ws-strategy-range">
              <span className="sr-only">{t('rangeLabel')} </span>
              {t('interval', {
                low: format.number(Math.round(row.typicalRangeP10)),
                high: format.number(Math.round(row.typicalRangeP90)),
              })}
            </small>
          </FigureAction>
        )
      case 'lifetimeSpending':
        return money.compact(row.medianLifetimeSpending)
      case 'floor':
        return row.guaranteedFloor && row.guaranteedFloor > 0
          ? money.full(row.guaranteedFloor)
          : t('none')
      case 'volatility':
        return row.volatilityRatio === null
          ? t('none')
          : format.number(row.volatilityRatio, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            }) + '×'
    }
    // A changed target invalidates just these four columns. A measured
    // budget with no misses has no conditional median, shown as a dash.
    if (!budget) return null
    const {
      rate,
      held,
      paths,
      medianMonthlyGapReal: gap,
      medianFirstAge: first,
      medianAffectedYears: years,
    } = budget
    switch (column) {
      case 'held':
        return (
          <Rate value={rate} kind="breakdown" action={breakdown}>
            {t('count', { held: format.number(held), paths: format.number(paths) })}
          </Rate>
        )
      case 'gap':
        return gap === null ? t('none') : money.withCents(gap)
      case 'firstGap':
        return first === null ? t('none') : format.number(first)
      case 'duration':
        return years === null ? t('none') : format.number(years)
    }
  }

  return columns.map((column) => {
    const highest =
      (column === 'success' && row && isBestValue(row.successRate, best.success)) ||
      (column === 'held' && budget && isBestValue(budget.rate, best.held))
    return (
      <td
        role="cell"
        key={column}
        data-column={column}
        data-testid={`strategy-compare-${column}`}
        data-highest={highest || undefined}
      >
        <span className="ws-strategy-label">{heading(column)}</span>
        {valueFor(column) ??
          (failed ? t('none') : <span aria-hidden="true" className="ws-skeleton" />)}
      </td>
    )
  })
}
