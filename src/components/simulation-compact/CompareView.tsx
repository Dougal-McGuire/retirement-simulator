'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import type { CashFlow, Plan, SimulationParams, SimulationResults } from '@/types'
import { MAX_COMPARISON_PLANS } from '@/types'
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
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { flowWindowLabel, monthFormatter } from '@/lib/plans/flowWindow'
import { comparisonRunCount, simulationFingerprint } from '@/lib/simulation/context'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { SimulationPrecision } from './SimulationPrecision'
import { planDisplayName } from '@/lib/plans/planName'
import { usePlanSwitch } from '@/components/workspace/PlanSwitchProvider'
import {
  useActivePlanId,
  useDuplicatePlan,
  usePlans,
  useSimulationParams,
} from '@/lib/stores/simulationStore'
import { useComparisonStore, useSetComparisonSelection } from '@/lib/stores/comparisonStore'
import { buildCompactKpis, type CompactKpis } from './metrics'
import { CompareFanChart, type CompareFanSeries } from './CompareFanChart'
import { CompareOutcomes } from './CompareOutcomes'
import { createCompareRunQueue, type CompareRunJob, type CompareRunQueue } from './compareRunQueue'
import { Skeleton } from '@/components/workspace/Skeleton'
import { ComparePlans, comparisonColor } from './ComparePlans'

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

interface CompareViewProps {
  onExit: () => void
  onOpenPlanEditor: () => void
}

interface PlanRun {
  plan: Plan
  params: SimulationParams
  results: SimulationResults
  kpis: CompactKpis
}

export function CompareView({ onExit, onOpenPlanEditor }: CompareViewProps) {
  const t = useTranslations('simulationCompact.compare')
  const tPlans = useTranslations('plans')
  const tSwitch = useTranslations('plans.comparison.flowSwitch')
  const tFlows = useTranslations('setup.cashFlows')
  const tSetting = useTranslations('workspace.recover')
  const format = useFormatter()
  const formatAssumption = useAssumptionValueFormatter()
  const locale = useLocale()
  const plans = usePlans()
  const activePlanId = useActivePlanId()
  const switchPlan = usePlanSwitch()
  const workingParams = useSimulationParams()
  const duplicatePlan = useDuplicatePlan()
  const displayReal = useDisplayReal()
  const [final, setFinal] = useState(false)

  const savedOrDraft = useCallback(
    (plan: Plan): SimulationParams => (plan.id === activePlanId ? workingParams : plan.params),
    [activePlanId, workingParams]
  )

  // The shared comparison selection wins when it still names the active plan
  // and a challenger (Overview's compare entry and the stress levers preselect
  // it); otherwise line up the first other plan.
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const stored = useComparisonStore
      .getState()
      .selectedIds.filter((id) => plans.some((plan) => plan.id === id))
    if (stored.includes(activePlanId) && stored.length >= 2) {
      return [activePlanId, ...stored.filter((id) => id !== activePlanId)].slice(
        0,
        MAX_COMPARISON_PLANS
      )
    }
    const next = plans.find((plan) => plan.id !== activePlanId)
    return next ? [activePlanId, next.id] : [activePlanId]
  })

  // Keep the shared selection in step so leaving and re-entering compare mode
  // does not throw the lineup away.
  const setStoredSelection = useSetComparisonSelection()
  useEffect(() => {
    setStoredSelection(selectedIds)
  }, [selectedIds, setStoredSelection])

  useEffect(() => {
    setSelectedIds((current) => {
      const valid = current.filter((id) => plans.some((plan) => plan.id === id))
      const withBase = [activePlanId, ...valid.filter((id) => id !== activePlanId)]
      return withBase.slice(0, MAX_COMPARISON_PLANS)
    })
  }, [plans, activePlanId])

  const selectedPlans = useMemo(
    () =>
      selectedIds
        .map((id) => plans.find((plan) => plan.id === id))
        .filter((plan): plan is Plan => plan !== undefined),
    [selectedIds, plans]
  )

  const selectedParams = useMemo(
    () => selectedPlans.map(savedOrDraft),
    [selectedPlans, savedOrDraft]
  )
  const runCount = comparisonRunCount(selectedParams, final)
  const hasMonteCarlo = selectedParams.some((params) => params.marketModel !== 'historical')
  const hasHistorical = selectedParams.some((params) => params.marketModel === 'historical')
  const paramsFor = useCallback(
    (plan: Plan) => {
      const params = savedOrDraft(plan)
      return params.marketModel === 'historical' ? params : { ...params, simulationRuns: runCount }
    },
    [runCount, savedOrDraft]
  )

  const [runsById, setRunsById] = useState<
    Record<string, { fingerprint: string; results: SimulationResults }>
  >({})
  const [running, setRunning] = useState(false)
  const [failedById, setFailedById] = useState<Record<string, string>>({})

  // One queue for the view's life: each plan runs once per fingerprint, however
  // often the effect below asks (it asks again whenever a result lands).
  const queueRef = useRef<CompareRunQueue<SimulationParams> | null>(null)
  useEffect(() => {
    const queue = createCompareRunQueue<SimulationParams, SimulationResults>({
      run: async (params) => {
        const { runSimulationInClient } = await import('@/lib/simulation/workerClient')
        return runSimulationInClient(params)
      },
      onResult: (id, fingerprint, results) =>
        setRunsById((current) => ({ ...current, [id]: { fingerprint, results } })),
      onError: (id, fingerprint) => setFailedById((current) => ({ ...current, [id]: fingerprint })),
      onRunningChange: setRunning,
    })
    queueRef.current = queue
    return () => {
      queue.dispose()
      queueRef.current = null
    }
  }, [])

  const staleJobs = useMemo<CompareRunJob<SimulationParams>[]>(
    () =>
      selectedPlans.flatMap((plan) => {
        const params = paramsFor(plan)
        const fingerprint = simulationFingerprint(params)
        return runsById[plan.id]?.fingerprint === fingerprint || failedById[plan.id] === fingerprint
          ? []
          : [{ id: plan.id, fingerprint, params }]
      }),
    [selectedPlans, runsById, paramsFor, failedById]
  )

  useEffect(() => {
    if (staleJobs.length === 0) return
    const timer = setTimeout(() => queueRef.current?.request(staleJobs), 200)
    return () => clearTimeout(timer)
  }, [staleJobs])

  const ready: PlanRun[] = useMemo(
    () =>
      selectedPlans.flatMap((plan) => {
        const entry = runsById[plan.id]
        if (!entry || entry.fingerprint !== simulationFingerprint(paramsFor(plan))) return []
        const params = paramsFor(plan)
        return [
          {
            plan,
            params,
            results: entry.results,
            kpis: buildCompactKpis(params, entry.results, { displayReal }),
          },
        ]
      }),
    [selectedPlans, runsById, paramsFor, displayReal]
  )

  const failedPlans = selectedPlans.filter(
    (plan) => failedById[plan.id] === simulationFingerprint(paramsFor(plan))
  )
  const hasError = failedPlans.length > 0
  const baseFailed = failedPlans.some((plan) => plan.id === activePlanId)
  const base = ready.find((run) => run.plan.id === activePlanId)
  const alts = useMemo(() => ready.filter((run) => run !== base), [ready, base])

  const planChoices = [...selectedPlans, ...plans.filter((plan) => !selectedIds.includes(plan.id))]
  const calculating = running || staleJobs.length > 0
  const status = calculating
    ? t('running')
    : hasError
      ? t('failed')
      : t('meta', { count: ready.length })

  function duplicateForComparison() {
    const copyId = duplicatePlan(activePlanId)
    if (copyId) setSelectedIds([copyId, ...selectedIds].slice(0, MAX_COMPARISON_PLANS))
  }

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
  const [showAllFlows, setShowAllFlows] = useState(false)
  const [differencesOnly, setDifferencesOnly] = useState(false)
  const filterActive = differencesOnly && ready.length > 1
  const rows = filterActive
    ? diffRows.filter(({ values }) => values.some((value) => value !== values[0]))
    : diffRows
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
    const off = !isCashFlowEnabled(flow)
    const indexing = flowIndexing(flow)
    return (
      <span className="compare-flow-cell">
        <span className="compare-flow-amount">
          {t(`flow.${flow.frequency}`, { amount: euro(flow.amount) })}
        </span>
        <span className="compare-flow-period">
          {flowWindowLabel(flow, ready[index].params, tFlows, { formatMonth })}
          {off && ` · ${tSwitch('off')}`}
        </span>
        {row.indexingDiffers && (
          <span className="compare-flow-period" data-testid="compare-flow-indexing">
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
          <span className="compare-flow-period" data-testid="compare-flow-tax">
            {flowTaxLabel(flow, ready[index].params)}
          </span>
        )}
      </span>
    )
  }

  const chartSeries = useMemo<CompareFanSeries[]>(() => {
    if (!base) return []
    return ready.map((run) => {
      const band = (displayReal && run.results.assetPercentilesReal) || run.results.assetPercentiles
      return {
        id: run.plan.id,
        name: planDisplayName(run.plan, tPlans),
        ages: run.results.ages,
        p20: band.p20,
        p50: band.p50,
        p80: band.p80,
        retirementAge: run.params.retirementAge,
        color: comparisonColor(selectedIds.indexOf(run.plan.id)),
        base: run === base,
      }
    })
  }, [ready, base, selectedIds, tPlans, displayReal])

  return (
    <div data-testid="compare-view">
      <header className="compare-header">
        <h2 id="compare-title" tabIndex={-1} className="compare-title">
          {t('title')}
        </h2>
        <ComparePlans
          plans={planChoices}
          selected={selectedIds}
          onSelect={setSelectedIds}
          onDuplicate={duplicateForComparison}
        />
        <div className="compare-header-end">
          <span className="compare-meta" role="status">
            {status}
          </span>
          <button
            type="button"
            className="workspace-button compare-exit"
            data-testid="compare-exit"
            onClick={onExit}
          >
            {t('exit')}
          </button>
        </div>
      </header>

      {selectedIds.length === 1 && (
        <p className="compare-hint">{plans.length === 1 ? t('copyHint') : t('selectAnother')}</p>
      )}
      <div className="compare-precision">
        {hasMonteCarlo && (
          <button
            type="button"
            className="workspace-button"
            data-testid="compare-final"
            aria-pressed={final}
            onClick={() => setFinal((current) => !current)}
          >
            <span className="compare-long">
              {final
                ? t('backToPreview')
                : t('runFinal', { runs: format.number(comparisonRunCount(selectedParams, true)) })}
            </span>
            <span className="compare-compact">
              {final
                ? t('quickShort')
                : t('runShort', { runs: format.number(comparisonRunCount(selectedParams, true)) })}
            </span>
          </button>
        )}
        <details>
          <summary>
            <ChevronDown size={16} aria-hidden="true" />
            {(calculating || hasError) && <span className="compare-compact">{status}</span>}
            <span className={calculating || hasError ? 'compare-long' : undefined}>
              {hasHistorical && hasMonteCarlo ? (
                t('mixedModels')
              ) : hasMonteCarlo ? (
                <>
                  <span className="compare-long">
                    {t(final ? 'finalPaths' : 'previewPaths', { runs: format.number(runCount) })}
                  </span>
                  <span className="compare-compact">
                    {t('shortPaths', { runs: format.number(runCount) })}
                  </span>
                </>
              ) : (
                t('historicalPaths')
              )}
            </span>
          </summary>
          {ready.map((run) => (
            <p key={run.plan.id}>
              <strong>
                {planDisplayName(run.plan, tPlans)} ·{' '}
                {formatSimulationRate(run.kpis.successRate, locale)}
              </strong>
              {' · '}
              <SimulationPrecision results={run.results} />
            </p>
          ))}
        </details>
        {hasError && (
          <button type="button" className="ws-link-button" onClick={() => setFailedById({})}>
            {t('retry')}
          </button>
        )}
      </div>

      <div className="compare-body" data-plans={ready.length}>
        {base && alts.length > 0 && (
          <CompareOutcomes
            base={base}
            others={alts}
            name={(plan) => planDisplayName(plan, tPlans)}
            displayReal={displayReal}
          />
        )}
        <div className="compare-chart">
          {chartSeries.length > 0 ? (
            <CompareFanChart series={chartSeries} displayReal={displayReal} />
          ) : baseFailed ? (
            <p className="ws-callout">{t('baseChartFailed')}</p>
          ) : (
            <div className="ds-card ws-fan" style={{ padding: 16 }}>
              <Skeleton height={40} width="16rem" />
              <Skeleton variant="chart" height={266} style={{ marginTop: 12 }} />
            </div>
          )}
        </div>

        <div className="compare-inputs">
          <div className="compare-inputs-head">
            <h3 id="compare-inputs-title">{t('inputs')}</h3>
            {ready.length > 1 && (
              <button
                type="button"
                className="compare-filter"
                aria-pressed={filterActive}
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
              data-testid="compare-inputs"
              aria-labelledby="compare-inputs-title"
            >
              <thead>
                <tr>
                  <th>{t('rows.parameter')}</th>
                  {ready.map((run, index) => {
                    const name = planDisplayName(run.plan, tPlans)
                    return (
                      <th
                        key={run.plan.id}
                        className="ds-num"
                        style={
                          index > 0
                            ? { color: comparisonColor(selectedIds.indexOf(run.plan.id)) }
                            : undefined
                        }
                      >
                        <span className="compare-col-head">
                          <span>{name}</span>
                          <button
                            type="button"
                            className="ws-link-button compare-edit-plan"
                            data-testid={`compare-edit-plan-${run.plan.id}`}
                            aria-label={t('editPlanAria', { name })}
                            onClick={(event) =>
                              switchPlan(run.plan.id, {
                                after: onOpenPlanEditor,
                                invoker: event.currentTarget,
                              })
                            }
                          >
                            {t('editPlan')}
                          </button>
                        </span>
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
                  const changed = row.values.some((value) => value !== row.values[0])
                  return (
                    <tr key={row.key} className={changed ? 'ds-row--behind' : undefined}>
                      <td>{row.label}</td>
                      {row.values.map((value, index) => (
                        <td
                          key={index}
                          className="ds-num"
                          style={changed && index > 0 ? { fontWeight: 600 } : undefined}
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
                    <td>{cashFlowDisplayName(row, (key) => tFlows(`defaults.${key}`))}</td>
                    {row.flows.map((_, index) => (
                      <td
                        key={index}
                        className="ds-num"
                        style={index > 0 ? { fontWeight: 600 } : undefined}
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
              <span>
                {filterActive
                  ? t('changesCount', { count: rows.length + flowRows.length })
                  : t('changedRows')}
              </span>
              <button type="button" className="ws-link-button" onClick={onOpenPlanEditor}>
                {t('openEditor')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
