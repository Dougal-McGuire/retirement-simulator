'use client'

import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useRateFormat } from '../ResultFigures'
import { useFormatter, useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import { useScenarioPlan } from '@/components/plans/useScenarioPlan'
import {
  buildScenarioParams,
  buildScenarioPatch,
  SCENARIO_APPLY_KEYS,
  type ScenarioId,
} from '@/lib/simulation/planInsights'
import { isLifetimeExpenseFlow } from '@/lib/simulation/cashFlows'
import { calculateCombinedExpenses } from '@/lib/simulation/engine'
import { useSimulationStore, useUpdateParams } from '@/lib/stores/simulationStore'
import { useUsableResults } from '@/components/workspace/useUsableResults'
import { simulationContextOf } from '@/lib/stores/useSimulationContext'
import { usePlanUndo } from '@/components/workspace/PlanUndo'
import { ScenarioPlanDialog } from '@/components/plans/ScenarioPlanDialog'
import { useNearViewport } from '../useNearViewport'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { SaturatedCallout } from './SaturatedCallout'
import { impactSeries } from './impact'
import { useBudgetEditor } from '../useBudgetEditor'
import { SpendingPendingDialog, type PendingSpending } from './SpendingPendingDialog'
import { ImpactStatus, RankingPlaceholder } from './ImpactStatus'
import { ImpactValue } from './ImpactValue'
import {
  sortLeverResults,
  useLeverMeasurements,
  type Measurements,
  type LeverResult,
} from './useLeverMeasurements'
import { useMoney } from '@/lib/hooks/useMoney'

/** The lever rows in their unmeasured order (names are known before any run). */
const SCENARIO_IDS = Object.keys(SCENARIO_APPLY_KEYS) as ScenarioId[]

/**
 * "Was am meisten bewirkt": the three stress levers, each measured against the
 * head's own figure, biggest effect first. Every row can be applied to the
 * draft ("Übernehmen", with undo) or saved as a new plan.
 *
 * Measurements come from `useLeverMeasurements`, which only uses the worker
 * when this list is near the screen and the reader is not changing anything.
 * Keep the row order while re-measuring, but withhold effects and actions
 * that would describe an older draft.
 */
export const LeverImpactList = memo(function LeverImpactList() {
  const rootRef = useRef<HTMLElement>(null)
  const near = useNearViewport(rootRef, '100px 0px', { once: false })
  const batch = useLeverMeasurements({ near })
  // The gate inside `useLeverMeasurements` follows the run state, which flips
  // in the head's urgent render. Only this shell re-renders then; the
  // rows below change when the measurement does.
  return <LeverImpactView rootRef={rootRef} {...batch} />
})

interface LeverImpactViewProps extends Measurements<LeverResult> {
  rootRef: RefObject<HTMLElement | null>
}

const LeverImpactView = memo(function LeverImpactView({
  rootRef,
  measurement,
  state,
  progress,
  retry,
}: LeverImpactViewProps) {
  const t = useTranslations('planDashboard.scenarios')
  const tl = useTranslations('workspace.levers')
  const format = useFormatter()
  const money = useMoney()
  const displayReal = useDisplayReal()
  const updateParams = useUpdateParams()
  const results = useUsableResults()
  const { activePlan, atPlanLimit, limitMessage, sourceName, saveScenario } = useScenarioPlan()

  // ---- Formatting -------------------------------------------------------------

  const formatPercent = useRateFormat()
  const formatCurrency = money.full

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

  // ---- Übernehmen (with undo) ----------------------------------------------------

  const runWithUndo = usePlanUndo()
  const editor = useBudgetEditor()
  const [cut, setCut] = useState<PendingSpending | null>(null)
  if (cut && (cut.planId !== activePlan?.id || !editor.field)) setCut(null)

  function requestApply(id: ScenarioId, source: HTMLButtonElement) {
    if (!editor.commitAmount()) return
    const item = id === 'lowerSpending' ? editor.pendingItem() : null
    if (item && activePlan) {
      if (!item.flow) {
        // Reveal and focus the first error, even in a folded Inputs pane.
        editor.commit()
        return
      }
      setCut({ name: item.name, flow: item.flow, source, planId: activePlan.id })
      return
    }
    apply(id)
  }

  // Applying a lever re-measures the list, which goes `inert` meanwhile: the
  // focused "Übernehmen" would drop focus to <body>. Focus waits on the
  // list's heading and returns to the lever's button once the list is live.
  const headingRef = useRef<HTMLHeadingElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [refocusLever, setRefocusLever] = useState<ScenarioId | null>(null)

  const apply = (id: ScenarioId) => {
    if (listRef.current?.contains(document.activeElement)) {
      headingRef.current?.focus({ preventScroll: true })
      setRefocusLever(id)
    }
    const { params } = useSimulationStore.getState()
    const patch = buildScenarioPatch(id, params)
    const name = nameOf(id, params.retirementAge, patch.retirementAge)
    runWithUndo(
      {
        testId: 'lever-applied-toast',
        message: tl('appliedToast', { name }),
      },
      () => updateParams(patch)
    )
  }

  // ---- Als neuen Plan speichern ----------------------------------------------------

  const [pending, setPending] = useState<{ id: ScenarioId; base: SimulationParams } | null>(null)
  const saveInvokerRef = useRef<HTMLElement | null>(null)
  // Use exactly the settings the new plan will keep, including prior edits
  // to the draft. Only copy the keys this change will affect.
  const proposal = useMemo(
    () =>
      pending ? { ...pending.base, ...buildScenarioPatch(pending.id, pending.base) } : undefined,
    [pending]
  )

  // ---- Rows -----------------------------------------------------------------------

  const ranking = state === 'pending'
  const baseResults = measurement?.base ?? results
  const base = baseResults?.params
  const scenarios = useMemo(() => (base ? buildScenarioParams(base) : []), [base])
  const context = baseResults ? simulationContextOf(baseResults.params, baseResults) : null
  const saturated = measurement?.saturated ?? false
  useEffect(() => {
    if (!refocusLever || state !== 'ready') return
    setRefocusLever(null)
    // Only if the reader has not moved on meanwhile.
    if (document.activeElement !== headingRef.current) return
    listRef.current
      ?.querySelector<HTMLElement>(
        `[data-lever="${refocusLever}"] [data-testid="stress-lever-apply"]`
      )
      ?.focus({ preventScroll: true })
  }, [refocusLever, state])

  const series = impactSeries(measurement?.rows ?? [], saturated, displayReal)
  const rows: Array<{ id: ScenarioId; lever: LeverResult | null }> = measurement
    ? sortLeverResults(series.rows, saturated).map((lever) => ({ id: lever.id, lever }))
    : SCENARIO_IDS.map((id) => ({ id, lever: null }))
  return (
    <section
      ref={rootRef}
      className="ws-levers-group"
      aria-labelledby="levers-impact-title"
      data-testid="lever-list"
      data-measure={state}
    >
      <header className="ws-levers-head">
        <h3 id="levers-impact-title" className="ws-levers-title" ref={headingRef} tabIndex={-1}>
          {tl('impactTitle')}
        </h3>
        <ImpactStatus heading={headingRef} state={state} progress={progress} retry={retry} />
      </header>

      <div
        ref={listRef}
        className="ws-levers-impact"
        data-stale={state === 'stale' || undefined}
        aria-busy={state === 'pending' || state === 'stale'}
        inert={ranking || state === 'stale'}
      >
        {/* The reference every delta is measured against, stated in full: the
            result bar's figure verbatim, at its run count. */}
        {context?.hasResults && (
          <p
            className="ws-levers-baseline"
            data-testid="stress-lever-baseline"
            data-baseline={context.successRate}
            data-runs={context.effectiveRuns}
          >
            {tl(context.marketModel === 'historical' ? 'baselineHistorical' : 'baseline', {
              rate: formatPercent(context.successRate),
              runs: format.number(context.effectiveRuns),
            })}
          </p>
        )}

        {saturated && measurement && (
          <SaturatedCallout
            base={measurement.base}
            real={series.real}
            testId="stress-lever-saturated"
          />
        )}

        <ul className="ws-levers-list" data-ranking={ranking || undefined}>
          {rows.map(({ id, lever }) => {
            const nameId = `stress-lever-${id}-name`
            const next = scenarios.find((entry) => entry.id === id)?.params
            const name = nameOf(id, base?.retirementAge, next?.retirementAge)
            const preview = base && next && previewOf(id, base, next)
            const previewId = `stress-lever-${id}-preview`
            return (
              <li key={id} className="ws-levers-row" data-testid="stress-lever" data-lever={id}>
                {ranking && <RankingPlaceholder />}
                <div className="ws-levers-row-text">
                  <p id={nameId} className="ws-levers-row-name">
                    {name}
                  </p>
                  <p
                    className="ws-levers-row-description"
                    id={previewId}
                    data-testid="lever-preview"
                  >
                    {preview?.text ?? t(`items.${id}.description`)}
                  </p>
                </div>
                <div className="ws-levers-effect">
                  {retry || (preview && !preview.enabled) ? (
                    <span aria-hidden="true">—</span>
                  ) : lever && state === 'ready' ? (
                    <ImpactValue impact={lever} saturated={saturated} bounds={series.bounds} />
                  ) : (
                    <span className="ws-skeleton ws-levers-effect-skeleton" aria-hidden="true" />
                  )}
                </div>
                <div className="ws-levers-actions">
                  <button
                    type="button"
                    className="ws-levers-button"
                    aria-label={tl('applyAria', { name })}
                    aria-describedby={previewId}
                    disabled={!preview?.enabled}
                    data-testid="stress-lever-apply"
                    onMouseDown={editor.keepAmountFocus}
                    onClick={(event) => requestApply(id, event.currentTarget)}
                  >
                    {tl('apply')}
                  </button>
                  <button
                    type="button"
                    className="ws-levers-button ws-levers-button-quiet"
                    aria-describedby={`${nameId} ${previewId}`}
                    disabled={atPlanLimit || !preview?.enabled}
                    title={t('savedHint')}
                    data-testid="stress-lever-save"
                    onMouseDown={editor.keepAmountFocus}
                    onClick={(event) => {
                      if (!editor.commitAmount()) return
                      saveInvokerRef.current = event.currentTarget
                      setPending({ id, base: useSimulationStore.getState().params })
                    }}
                  >
                    {tl('saveAsPlan')}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      {cut && (
        <SpendingPendingDialog
          request={cut}
          close={() => setCut(null)}
          apply={() => apply('lowerSpending')}
          heading={headingRef}
        />
      )}
      <ScenarioPlanDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        sourceName={sourceName}
        suggestedName={
          pending ? nameOf(pending.id, pending.base.retirementAge, proposal?.retirementAge) : ''
        }
        saved={activePlan?.params ?? pending?.base}
        proposal={proposal}
        returnFocusRef={saveInvokerRef}
        onConfirm={(name) =>
          proposal ? saveScenario(name, proposal, saveInvokerRef.current) : undefined
        }
        blockedReason={atPlanLimit ? limitMessage : undefined}
      />
    </section>
  )
})
