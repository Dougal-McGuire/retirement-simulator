import { useEffect, useMemo, useState } from 'react'
import { useSettledBase } from '@/components/workspace/levers/useLeverMeasurements'
import { runInBackgroundSlot } from '@/lib/simulation/backgroundQueue'
import { effectiveRunCount } from '@/lib/simulation/context'
import {
  comparisonBudget,
  summarizeComparison,
  type ComparisonResult,
} from '@/lib/simulation/strategyComparison'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import {
  WITHDRAWAL_STRATEGIES,
  type SimulationParams,
  type SimulationResults,
  type WithdrawalStrategy,
} from '@/types'

export type StrategyOutcomes = Partial<Record<WithdrawalStrategy, ComparisonResult>>

/** One free worker slot at a time. A budget test is local to the comparison:
 * each run supplies both the spending series and, if requested, the number
 * of paths meeting that particular target in every retirement year. */
export function useStrategyComparison(
  params: SimulationParams,
  near: boolean,
  target: number | null
) {
  const { gateOpen, gateRef, settled } = useSettledBase({ near })
  // The table is keyed by the plan's calculation fingerprint. A new
  // assumption drops every row. Within that table, Reset and two nearby
  // budget tests can alternate, even if they display the same cents.
  const [recent, setRecent] = useState<Partial<Record<WithdrawalStrategy, ComparisonResult[]>>>({})
  const outcomes = useMemo(() => {
    const selected: StrategyOutcomes = {}
    for (const rule of WITHDRAWAL_STRATEGIES) {
      const rows = recent[rule]
      if (rows) selected[rule] = rows.find((row) => row.budget?.target === target) ?? rows[0]
    }
    return selected
  }, [recent, target])
  const [failure, setFailure] = useState<{ target: number | null } | null>(null)
  const failed = failure?.target === target
  const active = params.withdrawalStrategy
  const missing = (rule: WithdrawalStrategy) => {
    const row = outcomes[rule]
    return !row || (target !== null && row.budget?.target !== target)
  }
  const pending = WITHDRAWAL_STRATEGIES.filter(missing)
  const next = pending.includes(active) ? active : pending[0]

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

    const original = comparisonBudget(params)
    function remember(rule: WithdrawalStrategy, result: ComparisonResult, placeholder = false) {
      setRecent((previous) => {
        const rows = previous[rule] ?? []
        if (placeholder && rows.length) return previous
        // Keep at most three summaries per rule, never the full simulations.
        const next = [result]
        for (const row of rows) {
          if (!row.budget || row.budget.target === result.budget?.target) continue
          if (next.length < 3) next.push(row)
          else if (row.budget.target === original) next[2] = row
        }
        return { ...previous, [rule]: next }
      })
    }

    async function measure(rule: WithdrawalStrategy, base: SimulationResults) {
      // The headline counts only at the same sample size and threshold.
      const sameSample =
        rule === base.params.withdrawalStrategy &&
        effectiveRunCount(params) === effectiveRunCount(base.params)
      const reuse =
        sameSample &&
        (target === null ||
          (target === base.params.lifestyleFloorMonthlyReal && base.shortfallDetails?.lifestyle))
      // A budget threshold only changes the gap report. While we count
      // matching paths, show the existing spending and rate immediately.
      if (sameSample && !reuse) {
        const current = summarizeComparison(base)
        remember(rule, current, true)
      }
      const result = reuse
        ? base
        : await runInBackgroundSlot(
            {
              ...params,
              withdrawalStrategy: rule,
              lifestyleFloorMonthlyReal: target ?? params.lifestyleFloorMonthlyReal,
            },
            wanted
          )
      if (!result || !wanted()) return
      const summary = summarizeComparison(result)
      if (target !== null && target !== summary.budget?.target) {
        throw new Error('No matching lifestyle summary for comparison')
      }
      remember(rule, summary)
    }
    void measure(next, settled).catch((error) => {
      if (!wanted()) return
      console.error('Strategy comparison failed:', error)
      setFailure({ target })
    })
    return () => {
      cancelled = true
    }
  }, [params, next, failed, gateOpen, gateRef, settled, target])

  return { outcomes, pending, failed, waiting: !gateOpen, retry: () => setFailure(null) }
}
