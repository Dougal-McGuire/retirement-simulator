'use client'

import { useMemo } from 'react'
import { useComparisonChoice } from './useComparisonChoice'
import { Pencil } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import type { CashFlow, Plan, SimulationParams } from '@/types'
import { CompactPlanName } from '@/components/plans/CompactPlanName'
import type { CompactKpis } from './metrics'
import { calculateCombinedExpenses } from '@/lib/simulation/engine'
import {
  buildAssumptionRows,
  buildFlowDiffRows,
  flowIndexing,
  type FlowDiffRow,
} from '@/lib/simulation/planDiff'
import { useAssumptionValueFormatter } from '@/components/plans/useAssumptionFormat'
import {
  isCashFlowEnabled,
  pensionStartAge,
  STATUTORY_PENSION_FLOW_ID,
} from '@/lib/simulation/cashFlows'
import { planDisplayName } from '@/lib/plans/planName'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { flowWindowLabel, monthFormatter } from '@/lib/plans/flowWindow'
import { usePlanSwitch } from '@/components/workspace/PlanSwitchProvider'

/** Flow rows shown before "Show n more items". */
const MAX_FLOW_ROWS = 8

/**
 * Assumption keys already covered by the 8 core comparison rows or the per-flow
 * diff rows. Any other differing assumption from `buildAssumptionRows` is
 * appended below the core rows so tax, market, asset, glide-path, or goal
 * differences are never invisible in the table.
 */
const CORE_COVERED_ASSUMPTION_KEYS = new Set([
  'retirementAge',
  'bridgeYears',
  'annualSavings',
  'monthlySpending',
  'annualSpending',
  'expenseItems',
  'averageROI',
  'withdrawalStrategy',
  'dsWithdrawalRate',
  'monthlyPension',
  'oneTimeIncomes',
  'scheduledIncome',
  'scheduledExpenses',
  'scheduledItems',
])

interface CompareInputsProps {
  ready: { plan: Plan; params: SimulationParams; kpis: CompactKpis }[]
  onOpenPlanEditor: () => void
}

export function CompareInputs({ ready, onOpenPlanEditor }: CompareInputsProps) {
  const t = useTranslations('simulationCompact.compare')
  const tPlans = useTranslations('plans')
  const tSwitch = useTranslations('plans.comparison.flowSwitch')
  const tFlows = useTranslations('setup.cashFlows')
  const tSetting = useTranslations('workspace.recover')
  const format = useFormatter()
  const formatAssumption = useAssumptionValueFormatter()
  const switchPlan = usePlanSwitch()

  // These strings also decide which rows appear under Differences only.
  // Never round an entered rate to the precision of the output figures.
  const inputPercent = (value: number) =>
    format.number(value, { style: 'percent', maximumFractionDigits: 5 })
  const euro = (value: number) =>
    format.number(value, {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })

  const strategyLabel = (params: SimulationParams) =>
    t(`strategy.${params.withdrawalStrategy}`, {
      rate: inputPercent(params.dsWithdrawalRate),
    })

  const diffRows = useMemo(() => {
    if (ready.length === 0) return []
    return [
      {
        key: 'retirementAge',
        label: t('rows.retirementAge'),
        values: ready.map((run) => format.number(run.params.retirementAge)),
      },
      {
        key: 'bridgeYears',
        label: t('rows.bridgeYears'),
        values: ready.map((run) =>
          run.kpis.mainPensionAge === null ? '–' : format.number(run.kpis.bridgeYears)
        ),
      },
      {
        key: 'savingsYears',
        label: t('rows.savingsYears'),
        values: ready.map((run) =>
          format.number(Math.max(0, run.params.retirementAge - run.params.currentAge))
        ),
      },
      {
        key: 'annualSavings',
        label: t('rows.annualSavings'),
        values: ready.map((run) => euro(run.params.annualSavings)),
      },
      {
        key: 'monthlySpending',
        label: t('rows.monthlySpending'),
        values: ready.map((run) =>
          formatAssumption(
            calculateCombinedExpenses(run.params.customExpenses).combinedMonthly,
            'currency'
          )
        ),
      },
      {
        key: 'expectedReturn',
        label: t('rows.expectedReturn'),
        values: ready.map((run) => inputPercent(run.params.averageROI)),
      },
      {
        key: 'withdrawalRule',
        label: t('rows.withdrawalRule'),
        values: ready.map((run) => strategyLabel(run.params)),
      },
      {
        key: 'pension',
        label: t('rows.pension'),
        // Each plan's own start: duplicating a plan and moving its statutory
        // pension from 67 to 63 changes the result, so it has to show here.
        values: ready.map((run) => {
          const amount = euro(run.params.monthlyPension)
          const statutory = (run.params.cashFlows ?? []).find(
            (flow) => flow.id === STATUTORY_PENSION_FLOW_ID
          )
          if (!statutory || !isCashFlowEnabled(statutory) || run.params.monthlyPension <= 0) {
            return t('perMonth', { amount })
          }
          const age = pensionStartAge(statutory, run.params.legalRetirementAge)
          return t('pensionFrom', { amount, age: format.number(age) })
        }),
      },
      ...buildAssumptionRows(ready.map((run) => run.params))
        .filter((row) => row.differs && !CORE_COVERED_ASSUMPTION_KEYS.has(row.key))
        .map((row) => ({
          key: `assumption:${row.key}`,
          label: tPlans(`comparison.assumptions.rows.${row.key}`),
          values: row.values.map((value) => formatAssumption(value, row.kind)),
        }))
        .filter((row) => row.values.some((value) => value !== row.values[0])),
    ]
  }, [ready, t, tPlans, format, formatAssumption])

  // Match the same item across plans before comparing its settings.
  const flowRows = useMemo(() => buildFlowDiffRows(ready.map((run) => run.params)), [ready])
  const [showAllFlows, setShowAllFlows] = useComparisonChoice('allFlows')
  const [differencesOnly, setDifferencesOnly] = useComparisonChoice('differencesOnly')
  const filterActive = differencesOnly && ready.length > 1
  const changedRows = diffRows.filter(({ values }) => values.some((value) => value !== values[0]))
  const rows = filterActive ? changedRows : diffRows
  const differenceCount = changedRows.length + flowRows.length
  const visibleFlowRows = showAllFlows ? flowRows : flowRows.slice(0, MAX_FLOW_ROWS)
  const hiddenFlowRows = flowRows.length - MAX_FLOW_ROWS

  const formatMonth = monthFormatter(format)

  function flowTaxLabel(flow: CashFlow, params: SimulationParams) {
    if (flow.kind === 'income') {
      return tFlows(`fields.taxTreatmentOptions.${flow.taxTreatment ?? 'none'}`)
    }
    const mode = flow.pensionTaxMode ?? 'share'
    if (mode !== 'share') return tFlows(`fields.pensionTaxModeOptions.${mode}`)
    const rate = inputPercent(flow.taxablePortion ?? params.pensionTaxablePortion)
    const label = tSetting('taxable', { rate })
    return flow.taxablePortion === undefined ? `${label} (${tSetting('default')})` : label
  }

  const flowCell = (row: FlowDiffRow, index: number) => {
    const flow = row.flows[index]
    if (!flow) {
      return (
        <>
          <span aria-hidden="true">—</span>
          <span className="sr-only">{tSwitch('absent')}</span>
        </>
      )
    }
    // Only the switch differs: say just that.
    if (row.change === 'switch' && !row.termsDiffer && !row.indexingDiffers && !row.taxDiffers) {
      return tSwitch(row.values[index])
    }
    const changed = row.changes[index]
    const off = !isCashFlowEnabled(flow)
    const indexing = flowIndexing(flow)
    return (
      <span className="compare-flow-cell">
        <span className="compare-flow-amount" data-changed={changed?.amount || undefined}>
          {t(`flow.${flow.frequency}`, { amount: euro(flow.amount) })}
        </span>
        <span className="compare-flow-period" data-changed={changed?.period || undefined}>
          {flowWindowLabel(flow, ready[index].params, tFlows, { formatMonth })}
          {off && ` · ${tSwitch('off')}`}
        </span>
        {row.indexingDiffers && (
          <span
            className="compare-flow-period"
            data-testid="compare-flow-indexing"
            data-changed={changed?.indexing || undefined}
          >
            {t(indexing.inflationLinked ? 'flow.linked' : 'flow.fixed')}
            {indexing.growthRate !== 0 &&
              ` · ${t('flow.growth', {
                rate: format.number(indexing.growthRate, {
                  style: 'percent',
                  maximumFractionDigits: 5,
                  signDisplay: 'always',
                }),
              })}`}
          </span>
        )}
        {row.taxDiffers && (
          <span
            className="compare-flow-period"
            data-testid="compare-flow-tax"
            data-changed={changed?.tax || undefined}
          >
            {flowTaxLabel(flow, ready[index].params)}
          </span>
        )}
      </span>
    )
  }

  return (
    <div className="compare-inputs">
      <div className="compare-inputs-head">
        <h3 id="compare-inputs-title" tabIndex={-1}>
          {t('inputs')}
        </h3>
        {ready.length > 1 && (
          <span id="compare-difference-count" data-testid="compare-difference-count">
            {t('changesCount', { count: differenceCount })}
          </span>
        )}
        {ready.length > 1 && (
          <button
            type="button"
            className="compare-filter"
            aria-pressed={filterActive}
            aria-controls="compare-input-table"
            aria-describedby="compare-difference-count"
            data-testid="compare-filter"
            onClick={() => setDifferencesOnly((open) => !open)}
          >
            {t('onlyChanges')}
          </button>
        )}
      </div>
      <div className="ds-table-wrap compare-table">
        <table
          className="ds-table"
          id="compare-input-table"
          data-testid="compare-inputs"
          aria-labelledby="compare-inputs-title"
        >
          <thead>
            <tr>
              <th scope="col">{t('rows.parameter')}</th>
              {ready.map((run) => {
                const name = planDisplayName(run.plan, tPlans)
                return (
                  <th key={run.plan.id} scope="col" className="ds-num" aria-label={name}>
                    <button
                      type="button"
                      className="compare-edit-plan"
                      data-testid={`compare-edit-plan-${run.plan.id}`}
                      title={t('editPlanAria', { name })}
                      onClick={(event) =>
                        switchPlan(run.plan.id, {
                          after: onOpenPlanEditor,
                          invoker: event.currentTarget,
                        })
                      }
                    >
                      <Pencil size={14} aria-hidden="true" />
                      <span className="compare-edit-label">{t('editPlan')}</span>{' '}
                      <CompactPlanName name={name} />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {filterActive && !rows.length && !flowRows.length && (
              <tr>
                <td colSpan={ready.length + 1}>{t('identical')}</td>
              </tr>
            )}
            {rows.map((row) => {
              const different = row.values.map((value) => value !== row.values[0])
              return (
                <tr
                  key={row.key}
                  className={different.includes(true) ? 'ds-row--behind' : undefined}
                >
                  <td role="rowheader">{row.label}</td>
                  {row.values.map((value, index) => (
                    <td
                      key={index}
                      className="ds-num"
                      data-different={different[index] || undefined}
                    >
                      {value}
                    </td>
                  ))}
                </tr>
              )
            })}
            {visibleFlowRows.map((row) => (
              <tr
                key={row.key}
                className="ds-row--behind"
                data-testid="compare-flow-row"
                data-flow-change={row.change}
              >
                <td role="rowheader">
                  {cashFlowDisplayName(row, (key) => tFlows(`defaults.${key}`))}
                </td>
                {row.flows.map((_, index) => (
                  <td
                    key={index}
                    className="ds-num"
                    data-different={row.changes[index] ? true : undefined}
                  >
                    {flowCell(row, index)}
                  </td>
                ))}
              </tr>
            ))}
            {hiddenFlowRows > 0 && (
              <tr>
                <td colSpan={ready.length + 1}>
                  <button
                    type="button"
                    className="ws-link-button"
                    data-testid="compare-flow-more"
                    aria-expanded={showAllFlows}
                    onClick={() => setShowAllFlows((open) => !open)}
                  >
                    {showAllFlows ? t('flow.less') : t('flow.more', { count: hiddenFlowRows })}
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="compare-table-foot">
          {differenceCount > 0 && <span>{t('changedRows')}</span>}
          <button type="button" className="ws-link-button" onClick={onOpenPlanEditor}>
            {t('openEditor')}
          </button>
        </div>
      </div>
    </div>
  )
}
