'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { worstDecileEnds } from '@/lib/insights/leverEffects'
import { measureImpact, type Impact } from './impact'
import type { SimulationParams, SimulationResults } from '@/types'
import { runInBackgroundSlot } from '@/lib/simulation/backgroundQueue'
import { simulationFingerprint } from '@/lib/simulation/context'
import {
  areSimulationParamsEqual,
  buildScenarioParams,
  type ScenarioId,
} from '@/lib/simulation/planInsights'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { useUsableResults } from '@/components/workspace/useUsableResults'
import { isUsableResults } from '@/lib/results/usableResults'
import { isRunBusy, selectProjectionIssue } from '../useRunStatus'
import { useWorkspace } from '../WorkspaceProvider'

/**
 * Quiet time after the last result before the levers are measured. Each
 * measurement is three full simulations on the one shared worker, which runs
 * jobs in order: started mid-drag they would sit in front of the result bar's
 * next run.
 */
export const LEVER_SETTLE_MS = 800

/**
 * Above this success rate every lever reads "+0.4 pts → 100 %", which tells
 * the reader nothing. Past it the list compares the worst decile's end assets,
 * a constraint that still moves.
 */
export const LEVER_SATURATION = 99

export interface LeverResult extends Impact {
  id: ScenarioId
}

export interface LeverGateInputs {
  /** The lever list is near the viewport. */
  near: boolean
  /** Compare mode: the sections are hidden. */
  comparing: boolean
  /** A run is loading or queued. */
  busy: boolean
  /** The shown results were computed for the current draft. */
  current: boolean
  /**
   * A control of the column is held (a slider being dragged, a stepper kept
   * pressed): the next step must not wait for a lever run.
   */
  holding: boolean
}

/**
 * Whether background lever runs may use the worker now. The control column
 * is always there, so the gate is idleness: the list is near the screen,
 * nothing is running, nothing is held, and the shown results are the
 * draft's. Everything the reader is doing wins.
 */
export function shouldMeasureLevers(gate: LeverGateInputs): boolean {
  return gate.near && !gate.comparing && !gate.busy && gate.current && !gate.holding
}

/**
 * True while a pointer is down on a control of the column — the one place
 * values are dragged. Typing needs no flag: each keystroke starts a run, and
 * the settle timer waits for the last one.
 */
function useColumnHold(): boolean {
  const [holding, setHolding] = useState(false)
  useEffect(() => {
    const down = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest('#edit-panel')) setHolding(true)
    }
    const up = () => setHolding(false)
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', up, true)
    document.addEventListener('pointercancel', up, true)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('pointercancel', up, true)
    }
  }, [])
  return holding
}

export const isLeverSaturated = (successRate: number) => successRate >= LEVER_SATURATION

/** P10 end assets — the constraint that still moves once success saturates. */
export const terminalP10 = (results: SimulationResults) => worstDecileEnds(results).nominal

/** One lever's effect: its run against the base result (same paths, same count). */
export function measureLever(
  id: ScenarioId,
  base: SimulationResults,
  scenario: SimulationResults
): LeverResult {
  return { id, ...measureImpact(base, scenario) }
}

/** Biggest effect first: by success-rate delta, or by worst-decile delta once saturated. */
export function sortLeverResults(levers: LeverResult[], saturated: boolean): LeverResult[] {
  return [...levers].sort((a, b) =>
    saturated ? b.worstDecileDelta - a.worstDecileDelta : b.delta - a.delta
  )
}

export interface SettledBase {
  /** `shouldMeasureLevers` for the current page state. */
  gateOpen: boolean
  /** The gate, readable from async code. */
  gateRef: RefObject<boolean>
  /**
   * Results that have stood for `LEVER_SETTLE_MS` with the gate open — the
   * base every background measurement is taken against.
   */
  settled: SimulationResults | null
}

/**
 * The gate and settle timer every background measurement shares: the list is
 * near the screen, nothing is running or held, and the shown results describe
 * the current draft — for `LEVER_SETTLE_MS`.
 */
export function useSettledBase({ near }: { near: boolean }): SettledBase {
  const { mode } = useWorkspace()
  const holding = useColumnHold()
  // Deferred inside the page's results scope: a landing run reaches the list
  // after the result head. The settle timer and the `getState()` checks
  // compare against the store, so a superseded result is never measured.
  const results = useUsableResults()
  // Narrow selectors: while a slider is scrubbed these flip a few times, and
  // only then does the list re-render.
  const busy = useSimulationStore((state) =>
    isRunBusy({
      loading: state.isLoading,
      pending: state.pendingRun,
      suspended: state.autoRunSuspended,
      stale: false,
      hasResults: isUsableResults(state.results),
      error: state.error,
      holding: false,
    })
  )
  const current = useSimulationStore(
    (state) =>
      isUsableResults(state.results) && areSimulationParamsEqual(state.params, state.results.params)
  )

  const gateOpen = shouldMeasureLevers({
    near,
    comparing: mode === 'compare',
    busy,
    current,
    holding,
  })
  const gateRef = useRef(gateOpen)
  useEffect(() => {
    gateRef.current = gateOpen
  }, [gateOpen])

  const [settled, setSettled] = useState<SimulationResults | null>(null)
  useEffect(() => {
    if (!gateOpen || !results || settled === results) return
    const timer = setTimeout(() => setSettled(results), LEVER_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [gateOpen, results, settled])

  return { gateOpen, gateRef, settled }
}

export interface ImpactRequest<T> {
  id: string
  params: SimulationParams
  measure: (scenario: SimulationResults) => T
}

interface Complete<T> {
  fingerprint: string
  base: SimulationResults
  rows: T[]
  saturated: boolean
}

export interface MeasurementStatus {
  state: 'pending' | 'stale' | 'ready' | 'error' | 'blocked'
  progress: { completed: number; total: number } | null
  retry?: () => void
}

export interface Measurements<T> extends MeasurementStatus {
  measurement: Complete<T> | null
}

/** Both lists use one worker slot and the same settle timer. Keep the
 * completed rows local until a whole list can be compared on one basis.
 * A retry resumes at the first missing row. A new basis starts a new list. */
export function useImpactMeasurements<T>(
  near: boolean,
  requests: (base: SimulationResults) => ImpactRequest<T>[]
): Measurements<T> {
  const { gateOpen, gateRef, settled } = useSettledBase({ near })
  const [last, setLast] = useState<Complete<T> | null>(null)
  const [progress, setProgress] = useState<MeasurementStatus['progress']>(null)
  const [failed, setFailed] = useState<SimulationResults | null>(null)
  const retry = useCallback(() => setFailed(null), [])
  const cacheRef = useRef<{ fingerprint: string; byId: Map<string, T> } | null>(null)
  const measured = last?.fingerprint

  useEffect(() => {
    if (!settled || !gateOpen || failed === settled) return
    if (useSimulationStore.getState().results !== settled) return
    const fingerprint = simulationFingerprint(settled.params)
    if (measured === fingerprint) return

    if (cacheRef.current?.fingerprint !== fingerprint) {
      cacheRef.current = { fingerprint, byId: new Map() }
    }
    const { byId } = cacheRef.current
    let cancelled = false
    const wanted = () =>
      !cancelled && gateRef.current && useSimulationStore.getState().results === settled

    const run = async () => {
      try {
        const jobs = requests(settled)
        for (const job of jobs) {
          if (byId.has(job.id)) continue
          if (!wanted()) return
          setProgress({ completed: byId.size, total: jobs.length })
          const result = await runInBackgroundSlot(job.params, wanted)
          if (!result) return
          if (!isUsableResults(result)) throw new Error('Unusable comparison result')
          // Still valid for this fingerprint if the list just left the screen.
          byId.set(job.id, job.measure(result))
        }
        if (!wanted()) return
        setFailed(null)
        setLast({
          fingerprint,
          base: settled,
          rows: jobs.map(({ id }) => byId.get(id)!),
          saturated: isLeverSaturated(settled.successRate),
        })
      } catch {
        if (wanted()) setFailed(settled)
      } finally {
        if (!cancelled) setProgress(null)
      }
    }
    void run()
    return () => {
      cancelled = true
      setProgress(null)
    }
  }, [requests, settled, gateOpen, gateRef, measured, failed])

  // A failed base calculation needs a new plan run. Retrying individual
  // rows cannot recover it because they wait for the current projection.
  const recalculate = useSimulationStore((store) => store.runSimulation)
  const state = useSimulationStore((store): MeasurementStatus['state'] => {
    if (selectProjectionIssue(store)) return 'blocked'
    if (failed && failed === store.results && areSimulationParamsEqual(store.params, failed.params))
      return 'error'
    if (!last) return 'pending'
    return areSimulationParamsEqual(store.params, last.base.params) ? 'ready' : 'stale'
  })
  const again = state === 'blocked' ? recalculate : state === 'error' ? retry : undefined
  return useMemo(
    () => ({
      measurement: state === 'error' || state === 'blocked' ? null : last,
      state,
      progress,
      retry: again,
    }),
    [state, last, progress, again]
  )
}

function leverRequests(base: SimulationResults): ImpactRequest<LeverResult>[] {
  return buildScenarioParams(base.params).map(({ id, params }) => ({
    id,
    params,
    measure: (result) => measureLever(id, base, result),
  }))
}

export function useLeverMeasurements({ near }: { near: boolean }) {
  return useImpactMeasurements(near, leverRequests)
}
