'use client'

import { memo, useLayoutEffect, useMemo, useRef, type MouseEvent, type RefObject } from 'react'
import { ArrowRight } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import type { CashFlow, SimulationParams } from '@/types'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { flowWindowLabel, monthFormatter } from '@/lib/plans/flowWindow'
import { isCashFlowEnabled } from '@/lib/simulation/cashFlows'
import { selectUncertainFlows, toggleCashFlow } from '@/lib/simulation/uncertainFlows'
import { useSimulationParams, useSimulationStore } from '@/lib/stores/simulationStore'
import { useNearViewport } from '../useNearViewport'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { SaturatedCallout } from './SaturatedCallout'
import { impactSeries } from './impact'
import { ImpactStatus, RankingPlaceholder } from './ImpactStatus'
import { ImpactValue } from './ImpactValue'
import { useBudgetEditor } from '../useBudgetEditor'
import { useWorkspace } from '../WorkspaceProvider'
import { impactMagnitude, useFlowMeasurements, type FlowImpact } from './useFlowMeasurements'
import type { Measurements } from './useLeverMeasurements'
import { useMoney } from '@/lib/hooks/useMoney'

/**
 * "Unsichere Posten": the plan's one-off, time-limited and extra items, each
 * with its on/off switch and what switching it does to the success rate —
 * "ohne: −12,3 Pkt." for an item that is on, "mit: …" for one that is off.
 *
 * The switch is the same draft edit as in the flow list (the bar goes to
 * "Ungespeichert", Verwerfen undoes it). Impacts are measured in the
 * background by `useFlowMeasurements`, under the levers' gate.
 */
export const UncertainFlowsList = memo(function UncertainFlowsList() {
  const rootRef = useRef<HTMLElement>(null)
  const near = useNearViewport(rootRef, '480px 0px', { once: false })
  const batch = useFlowMeasurements({ near })
  const params = useSimulationParams()
  return <UncertainFlowsView rootRef={rootRef} params={params} {...batch} />
})

interface UncertainFlowsViewProps extends Measurements<FlowImpact> {
  rootRef: RefObject<HTMLElement | null>
  params: SimulationParams
}

const UncertainFlowsView = memo(function UncertainFlowsView({
  rootRef,
  params,
  measurement,
  state,
  progress,
  retry,
}: UncertainFlowsViewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const tf = useTranslations('workspace.levers.flows')
  const tc = useTranslations('setup.cashFlows')
  const format = useFormatter()
  const money = useMoney()
  const displayReal = useDisplayReal()
  const { openEditor } = useWorkspace()
  const { keepAmountFocus, commitAmount } = useBudgetEditor()

  const { flows, hidden } = useMemo(() => selectUncertainFlows(params), [params])

  const saturated = measurement?.saturated ?? false
  const series = impactSeries(measurement?.rows ?? [], saturated, displayReal)
  const impacts = new Map(series.rows.map((row) => [row.id, row]))

  // Largest effect first once measured. The order is kept while the same
  // items are listed, so a row never jumps away under the pointer after its
  // own switch re-measures the plan.
  const orderRef = useRef<{ key: string; ids: string[] } | null>(null)
  const idKey = flows
    .map((flow) => flow.id)
    .sort()
    .join('|')
  if (orderRef.current && orderRef.current.key !== idKey) orderRef.current = null
  // A failed measurement offers real switches in plan order. On retry
  // keep those positions too, just as after a normal switch change.
  if (!orderRef.current && (retry || flows.length < 2)) {
    orderRef.current = { key: idKey, ids: flows.map((flow) => flow.id) }
  }
  if (
    !orderRef.current &&
    state === 'ready' &&
    measurement &&
    flows.every((flow) => impacts.has(flow.id))
  ) {
    const ranked = [...flows].sort(
      (a, b) =>
        impactMagnitude(impacts.get(b.id)!, measurement.saturated) -
        impactMagnitude(impacts.get(a.id)!, measurement.saturated)
    )
    orderRef.current = { key: idKey, ids: ranked.map((flow) => flow.id) }
  }
  const order = orderRef.current?.ids
  const ranking = !order
  const rows = order ? [...flows].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : flows

  const formatCurrency = money.full
  const nameOf = (flow: CashFlow) => cashFlowDisplayName(flow, (key) => tc(`defaults.${key}`))

  const formatMonth = monthFormatter(format)
  const periodOf = (flow: CashFlow) => flowWindowLabel(flow, params, tc, { formatMonth })

  // Updated headings, progress, failure messages and the phone save bar
  // can all move a switch even though the row order never changes. Keep
  // the last tap in place only until the user moves on or this batch ends.
  const tapped = useRef<{ button: HTMLButtonElement; top: number; draft: SimulationParams } | null>(
    null
  )
  useLayoutEffect(() => {
    const target = tapped.current
    if (!target) return
    const release = () => {
      tapped.current = null
    }
    if (target.draft !== params || !target.button.offsetHeight) return release()
    const shift = target.button.getBoundingClientRect().top - target.top
    if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: 'instant' })
    if (state !== 'stale' && state !== 'pending') return release()
    const controller = new AbortController()
    for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown', 'resize']) {
      window.addEventListener(event, release, {
        capture: true,
        passive: true,
        signal: controller.signal,
      })
    }
    return () => controller.abort()
  }, [params, state])

  // Read at click time: the switch always acts on the current draft, even
  // while the numbers beside it are being re-measured.
  const toggle = (id: string, button: HTMLButtonElement) => {
    if (!commitAmount()) return
    const top = button.getBoundingClientRect().top
    const { params: current, updateParams } = useSimulationStore.getState()
    updateParams({ cashFlows: toggleCashFlow(current.cashFlows ?? [], id) })
    tapped.current = { button, top, draft: useSimulationStore.getState().params }
  }

  const openFlow = (flow: CashFlow, event: MouseEvent<HTMLButtonElement>) =>
    openEditor({ panel: 'flows', fieldId: `cashflow-switch-${flow.id}` }, event.currentTarget)

  return (
    <section
      ref={rootRef}
      className="ws-levers-group"
      aria-labelledby="levers-flows-title"
      data-testid="uncertain-flows"
      data-measure={state}
    >
      <header className="ws-levers-head">
        <h3 id="levers-flows-title" className="ws-levers-title" ref={headingRef} tabIndex={-1}>
          {tf('title')}
        </h3>
        {flows.length > 0 && (
          <ImpactStatus heading={headingRef} state={state} progress={progress} retry={retry} />
        )}
      </header>
      <p className="ws-levers-lede">{tf('description')}</p>

      {saturated && measurement && flows.length > 0 && (
        <SaturatedCallout
          base={measurement.base}
          real={series.real}
          testId="uncertain-flows-saturated"
        />
      )}

      {flows.length === 0 ? (
        <p className="ws-levers-empty" data-testid="uncertain-flows-empty">
          {tf('empty')}{' '}
          <button
            type="button"
            className="ws-levers-link"
            data-testid="uncertain-flows-add"
            onClick={(event) => openEditor({ panel: 'flows' }, event.currentTarget)}
          >
            {tf('emptyAction')}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </p>
      ) : (
        <ul
          className="ws-levers-list ws-levers-flows"
          data-ranking={ranking || undefined}
          inert={ranking}
          aria-busy={ranking}
        >
          {rows.map((flow) => {
            const on = isCashFlowEnabled(flow)
            const name = nameOf(flow)
            const impact = impacts.get(flow.id)
            // A number measured for the other switch position answers the
            // other question; until re-measured the row shows a placeholder.
            const usable =
              state === 'ready' && impact && impact.measuredEnabled === on ? impact : null
            const perPayment = `${flow.kind === 'expense' ? '−' : '+'}${formatCurrency(flow.amount)}`
            return (
              <li
                key={flow.id}
                className="ws-levers-flow"
                data-testid="uncertain-flow"
                data-flow-id={flow.id}
                data-enabled={on ? 'true' : 'false'}
              >
                {ranking && <RankingPlaceholder />}
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={tc('switch.aria', { name })}
                  title={on ? tc('switch.label') : tc('switch.offHint')}
                  className="ws-switch ws-levers-flow-switch"
                  data-testid="uncertain-flow-switch"
                  onMouseDown={keepAmountFocus}
                  onClick={(event) => toggle(flow.id, event.currentTarget)}
                >
                  <span aria-hidden="true" className="ws-switch-track" />
                </button>
                <button
                  type="button"
                  className="ws-levers-flow-open"
                  aria-description={tf('open', { name })}
                  title={tf('open', { name })}
                  data-testid="uncertain-flow-open"
                  onClick={(event) => openFlow(flow, event)}
                >
                  <span className="ws-levers-flow-name">
                    <span>{name}</span>
                    {!on && <span className="ws-levers-flow-off">{tc('switch.off')}</span>}
                  </span>
                  <span className="ws-levers-flow-detail">
                    {perPayment} · {tc(`frequency.${flow.frequency}`)} · {periodOf(flow)}
                  </span>
                </button>
                <div className="ws-levers-effect ws-levers-flow-effect">
                  {retry ? (
                    <span aria-hidden="true">—</span>
                  ) : usable ? (
                    <ImpactValue
                      impact={usable}
                      saturated={saturated}
                      bounds={series.bounds}
                      flow={{ on, name }}
                    />
                  ) : (
                    <span className="ws-skeleton ws-levers-effect-skeleton" aria-hidden="true" />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {hidden > 0 && (
        <p className="ws-levers-note">
          <button
            type="button"
            className="ws-levers-link"
            onClick={(event) => openEditor({ panel: 'flows' }, event.currentTarget)}
          >
            {tf('more', { count: hidden })}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </p>
      )}
    </section>
  )
})
