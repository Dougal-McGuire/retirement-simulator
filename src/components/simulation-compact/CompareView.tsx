'use client'

import { type FocusEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import type { Plan, SimulationParams, SimulationResults } from '@/types'
import { MAX_COMPARISON_PLANS } from '@/types'
import { comparisonRunCount, simulationFingerprint } from '@/lib/simulation/context'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { SimulationPrecision } from './SimulationPrecision'
import { planDisplayName } from '@/lib/plans/planName'
import {
  useActivePlanId,
  useDuplicatePlan,
  usePlans,
  useSimulationParams,
} from '@/lib/stores/simulationStore'
import { useComparisonStore, useSetComparisonSelection } from '@/lib/stores/comparisonStore'
import { buildCompactKpis, type CompactKpis } from './metrics'
import { comparisonSpending } from './comparisonSpending'
import { CompareSections } from './CompareSections'
import { useComparisonChoice } from './useComparisonChoice'
import { useWorkspaceUiStore } from '@/components/workspace/useWorkspaceUiStore'
import { CompareFanChart, type CompareFanSeries } from './CompareFanChart'
import { CompareInputs } from './CompareInputs'
import { CompareOutcomes } from './CompareOutcomes'
import { createCompareRunQueue, type CompareRunJob, type CompareRunQueue } from './compareRunQueue'
import { usePlanSwitch } from '@/components/workspace/PlanSwitchProvider'
import { useWorkspace } from '@/components/workspace/WorkspaceProvider'
import { timelineFieldId } from '@/components/workspace/useCheckAssumptions'
import { Skeleton } from '@/components/workspace/Skeleton'
import { ComparePlans, comparisonColor } from './ComparePlans'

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

// A control can already be in the viewport but hidden by the pinned exit
// row or plan names. Reveal it on Tab without moving a pointer target.
function revealCompareControl(event: FocusEvent<HTMLDivElement>) {
  const target = event.target
  if (
    !event.currentTarget.contains(target) ||
    !target.matches(':focus-visible') ||
    target.closest('.compare-header')
  )
    return

  const rect = target.getBoundingClientRect()
  const style = getComputedStyle(target)
  const top = parseFloat(style.scrollMarginTop) || 0
  const bottom = innerHeight - (parseFloat(style.scrollMarginBottom) || 0)
  if (rect.top < top || rect.bottom > bottom) {
    // A nearest-edge scroll can be a no-op when the button is behind the
    // sticky header but within the physical viewport.
    target.scrollIntoView({ block: rect.top < top ? 'start' : 'end', behavior: 'instant' })
  }
}

export function CompareView({ onExit, onOpenPlanEditor }: CompareViewProps) {
  const t = useTranslations('simulationCompact.compare')
  const tPlans = useTranslations('plans')
  const format = useFormatter()
  const locale = useLocale()
  const plans = usePlans()
  const switchPlan = usePlanSwitch()
  function editComparedPlan(id: string, invoker: HTMLButtonElement) {
    switchPlan(id, { invoker, after: onOpenPlanEditor })
  }
  const { openEditor } = useWorkspace()
  const activePlanId = useActivePlanId()
  const workingParams = useSimulationParams()
  const duplicatePlan = useDuplicatePlan()
  const displayReal = useDisplayReal()
  const [final, setFinal] = useComparisonChoice('full')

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
    // A translated view can also have the other plans deliberately off.
    const returning = useWorkspaceUiStore.getState().comparison?.planId === activePlanId
    if (stored.includes(activePlanId) && (returning || stored.length >= 2)) {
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

  const chosenPlans = useMemo(
    () =>
      selectedIds
        .map((id) => plans.find((plan) => plan.id === id))
        .filter((plan): plan is Plan => plan !== undefined),
    [selectedIds, plans]
  )

  // A plan saved by an earlier release may have ages in the wrong
  // order. Keep it selectable for repair, but exclude it from the
  // common sample size, the worker queue and every result surface.
  const selectedPlans = useMemo(
    () => chosenPlans.filter((plan) => !timelineFieldId(savedOrDraft(plan))),
    [chosenPlans, savedOrDraft]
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

  const planChoices = [...chosenPlans, ...plans.filter((plan) => !selectedIds.includes(plan.id))]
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
        spending: comparisonSpending(run.results, displayReal),
        retirementAge: run.params.retirementAge,
        color: comparisonColor(selectedIds.indexOf(run.plan.id)),
        base: run === base,
      }
    })
  }, [ready, base, selectedIds, tPlans, displayReal])

  return (
    <div data-testid="compare-view" onFocusCapture={revealCompareControl}>
      <header className="compare-header">
        <CompareSections plans={chartSeries.length} calculating={calculating} />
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

      {chosenPlans.map((plan) => {
        const fieldId = timelineFieldId(savedOrDraft(plan))
        if (!fieldId) return null
        const name = planDisplayName(plan, tPlans)
        return (
          <p className="compare-check-ages" key={plan.id} data-testid="compare-check-ages">
            <span>{t('agesMissing', { name })}</span>
            <button
              type="button"
              className="ws-link-button"
              aria-label={t('checkPlan', { name })}
              onClick={(event) =>
                switchPlan(plan.id, {
                  invoker: event.currentTarget,
                  after: () => openEditor({ panel: 'person', fieldId }),
                })
              }
            >
              {t('checkAges')}
            </button>
          </p>
        )
      })}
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
            onEditPlan={editComparedPlan}
            base={base}
            others={alts}
            name={(plan) => planDisplayName(plan, tPlans)}
            displayReal={displayReal}
          />
        )}
        {chartSeries.length > 0 ? (
          <CompareFanChart loading={calculating} series={chartSeries} displayReal={displayReal} />
        ) : (
          <div className="compare-chart">
            {baseFailed ? (
              <p className="ws-callout">{t('baseChartFailed')}</p>
            ) : (
              <div className="ds-card ws-fan" style={{ padding: 16 }}>
                <Skeleton height={40} width="16rem" />
                <Skeleton variant="chart" height={266} style={{ marginTop: 12 }} />
              </div>
            )}
          </div>
        )}
        <CompareInputs
          onEditPlan={editComparedPlan}
          ready={ready}
          onOpenPlanEditor={onOpenPlanEditor}
        />
      </div>
    </div>
  )
}
