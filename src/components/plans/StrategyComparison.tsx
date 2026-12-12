'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useNearViewport } from '@/components/workspace/useNearViewport'
import { useSettledBase } from '@/components/workspace/levers/useLeverMeasurements'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import { runInBackgroundSlot } from '@/lib/simulation/backgroundQueue'
import { effectiveRunCount, simulationFingerprint } from '@/lib/simulation/context'
import {
  bestStrategyValues,
  corridorReferenceAge,
  isBestValue,
  summarizeStrategyOutcome,
  type StrategyOutcomeMetrics,
} from '@/lib/simulation/spendingCorridor'
import { useSimulationStore, useUpdateParams } from '@/lib/stores/simulationStore'
import {
  WITHDRAWAL_STRATEGIES,
  type SimulationParams,
  type SimulationResults,
  type WithdrawalStrategy,
} from '@/types'

type Outcomes = Partial<Record<WithdrawalStrategy, StrategyOutcomeMetrics>>
type Props = { params: SimulationParams; visible: boolean }

export function StrategyComparison({ params, visible }: Props) {
  const base = useMemo(
    () => ({ ...params, simulationRuns: Math.min(params.simulationRuns, 1200) }),
    [params]
  )
  // Every row overrides the strategy. Switching the active row only changes
  // the reference for the deltas. A different plan clears all rows at once.
  const key = useMemo(
    () => simulationFingerprint({ ...base, withdrawalStrategy: WITHDRAWAL_STRATEGIES[0] }),
    [base]
  )
  return <ComparisonTable key={key} params={base} visible={visible} />
}

/** Run one missing rule per free worker slot, resuming after a tab switch. */
function useComparison(params: SimulationParams, near: boolean) {
  const { gateOpen, gateRef, settled } = useSettledBase({ near })
  const [outcomes, setOutcomes] = useState<Outcomes>({})
  const [failed, setFailed] = useState(false)
  const active = params.withdrawalStrategy
  const next = outcomes[active] ? WITHDRAWAL_STRATEGIES.find((rule) => !outcomes[rule]) : active

  useEffect(() => {
    if (
      !next ||
      failed ||
      !gateOpen ||
      !settled ||
      useSimulationStore.getState().results !== settled
    )
      return
    let cancelled = false
    const wanted = () =>
      !cancelled && gateRef.current && useSimulationStore.getState().results === settled

    async function measure(rule: WithdrawalStrategy, base: SimulationResults) {
      // The headline is already one of our five rows unless its run count
      // exceeds the comparison cap. Never mix sample sizes.
      const reuse =
        rule === base.params.withdrawalStrategy &&
        effectiveRunCount(params) === effectiveRunCount(base.params)
      const result = reuse
        ? base
        : await runInBackgroundSlot({ ...params, withdrawalStrategy: rule }, wanted)
      if (!result || !wanted()) return
      const summary = summarizeStrategyOutcome(result.params, result)
      setOutcomes((previous) => ({ ...previous, [rule]: summary }))
    }
    void measure(next, settled).catch((error) => {
      if (!wanted()) return
      console.error('Strategy comparison failed:', error)
      setFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [params, next, failed, gateOpen, gateRef, settled])

  return { outcomes, failed, waiting: !gateOpen, retry: () => setFailed(false) }
}

const columns = ['success', 'monthly', 'lifetimeSpending', 'floor', 'volatility'] as const

function ComparisonTable({ params, visible }: Props) {
  const t = useTranslations('withdrawalPlanner.compare')
  const steps = useTranslations('withdrawalPlanner.steps')
  const labels = useTranslations('parameterControls.fields.withdrawalStrategy.options')
  const rateChange = useTranslations('simulationCompact.compare.rateChange')
  const locale = useLocale()
  const format = useFormatter()
  const money = useMoney()
  const updateParams = useUpdateParams()
  const ref = useRef<HTMLDivElement>(null)
  const near = useNearViewport(ref, '200px 0px', { once: false })
  const { outcomes, failed, waiting, retry } = useComparison(params, visible && near)
  const active = params.withdrawalStrategy
  const reference = outcomes[active]
  const rows = Object.values(outcomes)
  const total = WITHDRAWAL_STRATEGIES.length
  const ready = rows.length === total
  const age = corridorReferenceAge(params)
  const best = ready ? bestStrategyValues(rows) : null
  const scale = Math.max(1, ...rows.map((row) => row.typicalRangeP90))
  const position = (value: number) => (value / scale) * 100 + '%'
  const runs = format.number(effectiveRunCount(params))

  return (
    <div className="ws-strategies" ref={ref}>
      <div className="ws-strategies-context">
        <p role="status">
          {failed
            ? t('error')
            : ready
              ? t('paths', { runs })
              : waiting
                ? t('waiting')
                : t('progress', { done: rows.length, total })}
        </p>
        {failed ? (
          <button className="ws-text-link" type="button" onClick={retry}>
            {t('rerun')}
          </button>
        ) : (
          <span>{t('basis')}</span>
        )}
      </div>
      <table
        className="ws-strategies-table"
        role="table"
        data-testid="strategy-compare-table"
        aria-busy={!ready && !failed}
        aria-label={steps('compare')}
      >
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              {t('columns.strategy')}
            </th>
            {columns.map((column) => (
              <th key={column} scope="col" role="columnheader">
                {t(`columns.${column}`, { age })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {WITHDRAWAL_STRATEGIES.map((rule) => {
            const row = outcomes[rule]
            const selected = rule === active
            const label = labels(`${rule}.label`)
            const showDelta = row && reference && !selected
            const highest = row && isBestValue(row.successRate, best?.successRate)
            const values = row && {
              success: (
                <>
                  <strong>{formatSimulationRate(row.successRate, locale)}</strong>
                  <span className="ws-strategy-track" aria-hidden="true">
                    <span style={{ width: row.successRate + '%' }} />
                  </span>
                  {showDelta && (
                    <small>
                      {formatSimulationRateDelta(
                        row.successRate - reference.successRate,
                        locale,
                        rateChange
                      )}
                    </small>
                  )}
                </>
              ),
              monthly: (
                <>
                  <span className="ws-strategy-monthly">
                    {showDelta && (
                      <small>
                        {money.signed(
                          Math.round(row.typicalMedianMonthly) -
                            Math.round(reference.typicalMedianMonthly)
                        )}
                      </small>
                    )}
                    <strong>{money.full(row.typicalMedianMonthly)}</strong>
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
                  <small>
                    {money.full(row.typicalRangeP10)} – {money.full(row.typicalRangeP90)}
                  </small>
                </>
              ),
              lifetimeSpending: money.compact(row.medianLifetimeSpending),
              floor:
                row.guaranteedFloor && row.guaranteedFloor > 0
                  ? money.full(row.guaranteedFloor)
                  : t('none'),
              volatility:
                row.volatilityRatio === null
                  ? t('none')
                  : format.number(row.volatilityRatio, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    }) + '×',
            }

            return (
              <tr
                role="row"
                key={rule}
                data-testid="strategy-compare-row"
                data-strategy={rule}
                data-active={selected || undefined}
              >
                <th scope="row" role="rowheader">
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-disabled={selected || !ready}
                    onClick={() => {
                      if (!selected && ready) updateParams({ withdrawalStrategy: rule })
                    }}
                    data-testid={`strategy-compare-apply-${rule}`}
                  >
                    {label}
                    <span>
                      {selected ? (
                        <>
                          <Check size={14} aria-hidden="true" />
                          {t('active')}
                        </>
                      ) : (
                        <>
                          {t('apply')}
                          <ArrowRight size={14} aria-hidden="true" />
                        </>
                      )}
                    </span>
                  </button>
                </th>
                {columns.map((column) => (
                  <td
                    role="cell"
                    key={column}
                    data-column={column}
                    data-testid={`strategy-compare-${column}`}
                    data-highest={(column === 'success' && highest) || undefined}
                  >
                    <span className="ws-strategy-label" aria-hidden="true">
                      {t(`columns.${column}`, { age })}
                    </span>
                    {values ? (
                      values[column]
                    ) : failed ? (
                      t('none')
                    ) : (
                      <span aria-hidden="true" className="ws-skeleton" />
                    )}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="ws-strategies-key">
        <span aria-hidden="true" />
        {t('range')}
      </p>
      <details className="ws-withdrawal-disclosure">
        <summary>{t('details')}</summary>
        <p className="ws-withdrawal-muted">{t('runsNote', { age })}</p>
      </details>
    </div>
  )
}
