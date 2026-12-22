'use client'

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { dependableSpending } from '@/lib/simulation/budgetBreakdown'
import {
  buildAssumptionChecks,
  RETURN_CHECKS,
  type AssumptionCheckId,
} from '@/lib/simulation/assumptionChecks'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import type { SimulationParams, SimulationResults } from '@/types'
import { useActiveSection, useColumnOpen } from '../useWorkspaceUiStore'
import { useWorkspace } from '../WorkspaceProvider'
import {
  useImpactMeasurements,
  type ImpactRequest,
  type Measurements,
  type MeasurementStatus,
} from './useLeverMeasurements'

export interface AssumptionOutcome {
  successRate: number
  /** Monthly spending nine in ten paths kept up, in today's euros. */
  spending: ReturnType<typeof dependableSpending>
}

export interface AssumptionResult extends AssumptionOutcome {
  id: AssumptionCheckId
  params: SimulationParams
}

export const assumptionOutcome = (results: SimulationResults): AssumptionOutcome => ({
  successRate: results.successRate,
  spending: dependableSpending(results.shortfallDetails, results.params.lifestyleFloorMonthlyReal),
})

function requestsFor(wanted: (id: AssumptionCheckId) => boolean) {
  return (base: SimulationResults): ImpactRequest<AssumptionResult>[] =>
    buildAssumptionChecks(base.params)
      .filter(({ id }) => wanted(id))
      .map(({ id, params }) => ({
        id,
        params,
        measure: (result) => ({ id, params, ...assumptionOutcome(result) }),
      }))
}
const returnRequests = requestsFor((id) => RETURN_CHECKS.includes(id))
const otherRequests = requestsFor((id) => !RETURN_CHECKS.includes(id))

interface AssumptionChecks {
  returns: Measurements<AssumptionResult>
  others: Measurements<AssumptionResult>
  setListNear: Dispatch<SetStateAction<boolean>>
}

const AssumptionContext = createContext<AssumptionChecks | null>(null)

/**
 * The range beside the success rate and the list under Wirkung show the same
 * two return checks. They are measured once for both; the other checks only
 * run once the list comes near the screen.
 */
export function AssumptionChecksProvider({ children }: { children: ReactNode }) {
  const [listNear, setListNear] = useState(false)
  const { panelMode } = useWorkspace()
  const section = useActiveSection()
  const columnOpen = useColumnOpen()
  // On a phone the inputs take the place of the result.
  const headShown = section === 'result' && !(panelMode === 'sheet' && columnOpen)
  const returns = useImpactMeasurements(headShown || listNear, returnRequests)
  const others = useImpactMeasurements(listNear, otherRequests)
  const value = useMemo(() => ({ returns, others, setListNear }), [returns, others])
  return <AssumptionContext.Provider value={value}>{children}</AssumptionContext.Provider>
}

function useAssumptionContext() {
  const checks = useContext(AssumptionContext)
  if (!checks) throw new Error('Assumption checks require an AssumptionChecksProvider')
  return checks
}

/** What one point less and one point more return do to the success rate. */
export function useReturnRange() {
  const { returns } = useAssumptionContext()
  const rows = returns.state === 'ready' ? returns.measurement?.rows : undefined
  return { state: returns.state, rates: rows?.map(({ successRate }) => successRate) ?? null }
}

const PRIORITY: readonly MeasurementStatus['state'][] = [
  'blocked',
  'error',
  'stale',
  'pending',
  'ready',
]

/** Every check, for the list. `near` says when the remaining ones may run. */
export function useAssumptionChecks(near: boolean): Measurements<AssumptionResult> {
  const { returns, others, setListNear } = useAssumptionContext()
  const total = useSimulationStore((store) => buildAssumptionChecks(store.params).length)
  useEffect(() => {
    setListNear(near)
    return () => setListNear(false)
  }, [near, setListNear])

  return useMemo(() => {
    const parts = [returns, others]
    const state = PRIORITY.find((candidate) => parts.some((part) => part.state === candidate))!
    const measurement =
      returns.measurement &&
      others.measurement &&
      returns.measurement.fingerprint === others.measurement.fingerprint
        ? {
            ...others.measurement,
            rows: [...returns.measurement.rows, ...others.measurement.rows],
          }
        : null
    return {
      state: state === 'ready' && !measurement ? 'pending' : state,
      measurement,
      progress: parts.some((part) => part.progress)
        ? {
            completed: parts.reduce(
              (sum, { progress, state: part, measurement: done }) =>
                sum + (progress?.completed ?? (part === 'ready' ? done!.rows.length : 0)),
              0
            ),
            total,
          }
        : null,
      // A lost plan run is one retry. Two interrupted halves are two.
      retry:
        state === 'blocked'
          ? parts.find((part) => part.state === 'blocked')!.retry
          : state === 'error'
            ? () => parts.forEach((part) => part.state === 'error' && part.retry?.())
            : undefined,
    }
  }, [returns, others, total])
}
