import { DEFAULT_PARAMS } from '@/types'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { setActiveAuthUserId } from '@/lib/stores/persistenceKey'
import {
  planResultKey,
  recentResult,
  rememberResult,
  resetSavedPlanResults,
  subscribeToPlanResults,
} from '../planResultsCache'

const params = { ...DEFAULT_PARAMS, simulationRuns: 3 }
const result = { results: runMonteCarloSimulation(params), resultsComputedAt: 1234 }

describe('recent plan results', () => {
  afterEach(() => {
    resetSavedPlanResults()
    setActiveAuthUserId(null)
  })

  it('keeps the same inputs separate across workspaces', () => {
    const signedOut = planResultKey(params)
    rememberResult(signedOut, result)
    setActiveAuthUserId('first')
    expect(recentResult(planResultKey(params))).toBeUndefined()
    rememberResult(planResultKey(params), result)
    setActiveAuthUserId('second')
    expect(recentResult(planResultKey(params))).toBeUndefined()
    setActiveAuthUserId(null)
    expect(recentResult(planResultKey({ ...params }))).toBe(result)
  })

  it('ignores object insertion order while preserving item order and labels', () => {
    // A slider edit reconciles a legacy list. Undo sanitises the same
    // flows, writing nameKey before amount rather than after it.
    const cashFlows = params.cashFlows.map(
      (flow) =>
        ({ amount: flow.amount, ...Object.fromEntries(Object.entries(flow)) }) as typeof flow
    )
    expect(planResultKey({ ...params, cashFlows })).toBe(planResultKey(params))
    expect(planResultKey({ ...params, cashFlows: [...cashFlows].reverse() })).not.toBe(
      planResultKey(params)
    )
    expect(
      planResultKey({
        ...params,
        cashFlows: cashFlows.map((flow) => ({ ...flow, name: 'Changed' })),
      })
    ).not.toBe(planResultKey(params))
  })

  it('keeps the original computation time when a saved line is reused', () => {
    const key = planResultKey(params)
    const observer = jest.fn()
    const unsubscribe = subscribeToPlanResults(observer)
    try {
      rememberResult(key, result)
      rememberResult(key, { ...result, resultsComputedAt: 7890 })
      expect(recentResult(key)).toBe(result)
      expect(observer).toHaveBeenCalledTimes(1)
    } finally {
      unsubscribe()
    }
    rememberResult('other', result)
    expect(observer).toHaveBeenCalledTimes(1)
  })

  it('retains the active comparison inside the six records while older drafts roll off', () => {
    rememberResult('saved', result)
    for (let index = 0; index < 19; index++)
      rememberResult(String(index), { ...result, resultsComputedAt: index }, 'saved')
    expect(recentResult('saved')).toBe(result)
    expect(recentResult('saved')?.resultsComputedAt).toBe(1234)
    for (let index = 0; index < 14; index++) expect(recentResult(String(index))).toBeUndefined()
    for (let index = 14; index < 19; index++)
      expect(recentResult(String(index))?.resultsComputedAt).toBe(index)
    // A different plan can use the space immediately.
    rememberResult('next', result)
    expect(recentResult('saved')).toBeUndefined()
    expect(recentResult('14')).toBeDefined()
  })

  it('retains the six most recently used records without growing with the session', () => {
    for (let index = 0; index < 6; index++) rememberResult(String(index), result)
    rememberResult('0', result)
    rememberResult('6', result)
    expect(recentResult('0')).toBe(result)
    expect(recentResult('1')).toBeUndefined()
    expect(recentResult('6')).toBe(result)
  })
})
