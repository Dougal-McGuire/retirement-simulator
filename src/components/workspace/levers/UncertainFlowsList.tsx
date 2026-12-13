'use client'

import { memo, useMemo, useRef, type MouseEvent, type RefObject } from 'react'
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
import { ImpactValue } from './ImpactValue'
import { useWorkspace } from '../WorkspaceProvider'
import { impactMagnitude, useFlowMeasurements, type FlowMeasurement } from './useFlowMeasurements'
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
  const near = useNearViewport(rootRef, '100px 0px', { once: false })
  const { measurement, fresh, measuring } = useFlowMeasurements({ near })
  const params = useSimulationParams()
  return (
    <UncertainFlowsView
      rootRef={rootRef}
      params={params}
      measurement={measurement}
      fresh={fresh}
      measuring={measuring}
    />
  )
})

interface UncertainFlowsViewProps {
  rootRef: RefObject<HTMLElement | null>
  params: SimulationParams
  measurement: FlowMeasurement | null
  fresh: boolean
  measuring: boolean
}

const UncertainFlowsView = memo(function UncertainFlowsView({
  rootRef,
  params,
  measurement,
  fresh,
  measuring,
}: UncertainFlowsViewProps) {
  const tl = useTranslations('workspace.levers')
  const tf = useTranslations('workspace.levers.flows')
  const tc = useTranslations('setup.cashFlows')
  const format = useFormatter()
  const money = useMoney()
  const displayReal = useDisplayReal()
  const { openEditor } = useWorkspace()

  const { flows, hidden } = useMemo(() => selectUncertainFlows(params), [params])

  const saturated = measurement?.saturated ?? false
  const series = impactSeries(measurement?.byId.values() ?? [], saturated, displayReal)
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
  if (!orderRef.current && measurement && flows.every((flow) => impacts.has(flow.id))) {
    const ranked = [...flows].sort(
      (a, b) =>
        impactMagnitude(impacts.get(b.id)!, measurement.saturated) -
        impactMagnitude(impacts.get(a.id)!, measurement.saturated)
    )
    orderRef.current = { key: idKey, ids: ranked.map((flow) => flow.id) }
  }
  const order = orderRef.current?.ids
  const rows = order ? [...flows].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : flows

  const status =
    flows.length === 0
      ? null
      : measuring || !measurement
        ? tl('measuring')
        : !fresh
          ? tl('waiting')
          : null

  const formatCurrency = money.full
  const nameOf = (flow: CashFlow) => cashFlowDisplayName(flow, (key) => tc(`defaults.${key}`))

  const formatMonth = monthFormatter(format)
  const periodOf = (flow: CashFlow) => flowWindowLabel(flow, params, tc, { formatMonth })

  // Read at click time: the switch always acts on the current draft, even
  // while the numbers beside it are being re-measured.
  const toggle = (id: string) => {
    const { params: current, updateParams } = useSimulationStore.getState()
    updateParams({ cashFlows: toggleCashFlow(current.cashFlows ?? [], id) })
  }

  const openFlow = (flow: CashFlow, event: MouseEvent<HTMLButtonElement>) =>
    openEditor({ panel: 'flows', fieldId: `cashflow-switch-${flow.id}` }, event.currentTarget)

  const state = measurement ? (fresh ? 'ready' : 'stale') : 'pending'
  return (
    <section
      ref={rootRef}
      className="ws-levers-group"
      aria-labelledby="levers-flows-title"
      data-testid="uncertain-flows"
      data-measure={state}
    >
      <header className="ws-levers-head">
        <h3 id="levers-flows-title" className="ws-levers-title">
          {tf('title')}
        </h3>
        {/* Visual only: a live region here spoke "measuring" after every edit;
            settled results are announced once by the page (ResultAnnouncer). */}
        <p className="ws-levers-status">{status}</p>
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
        <ul className="ws-levers-list ws-levers-flows" data-stale={state === 'stale' || undefined}>
          {rows.map((flow) => {
            const on = isCashFlowEnabled(flow)
            const name = nameOf(flow)
            const impact = impacts.get(flow.id)
            // A number measured for the other switch position answers the
            // other question; until re-measured the row shows a placeholder.
            const usable = impact && impact.measuredEnabled === on ? impact : null
            const perPayment = `${flow.kind === 'expense' ? '−' : '+'}${formatCurrency(flow.amount)}`
            return (
              <li
                key={flow.id}
                className="ws-levers-flow"
                data-testid="uncertain-flow"
                data-flow-id={flow.id}
                data-enabled={on ? 'true' : 'false'}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={tc('switch.aria', { name })}
                  title={on ? tc('switch.label') : tc('switch.offHint')}
                  className="ws-switch ws-levers-flow-switch"
                  data-testid="uncertain-flow-switch"
                  onClick={() => toggle(flow.id)}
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
                  {usable ? (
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
