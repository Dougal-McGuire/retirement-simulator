import { DEFAULT_PARAMS, MAX_PLANS } from '@/types'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { deletePlanWithUndo } from '@/components/plans/planDeleteUndo'

const showActionToastMock = jest.fn()
const toastSuccessMock = jest.fn()
const toastErrorMock = jest.fn()

jest.mock('@/components/ui/action-toast', () => ({
  showActionToast: (opts: unknown) => showActionToastMock(opts),
}))

jest.mock('@/components/ui/toast', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccessMock(...args),
    error: (...args: unknown[]) => toastErrorMock(...args),
  },
}))

const t = (key: string, values?: Record<string, string>) =>
  values ? `${key}:${JSON.stringify(values)}` : key

describe('deletePlanWithUndo', () => {
  const initialState = useSimulationStore.getState()

  beforeEach(() => {
    jest.clearAllMocks()
    useSimulationStore.setState({
      ...initialState,
      autoRunSuspended: true,
    })
  })

  it('returns false and shows no toast when only one plan remains or the plan is already gone', () => {
    const onlyPlan = useSimulationStore.getState().plans[0]

    expect(deletePlanWithUndo(onlyPlan, t)).toBe(false)
    expect(showActionToastMock).not.toHaveBeenCalled()
    expect(useSimulationStore.getState().plans).toHaveLength(1)

    const secondId = useSimulationStore.getState().createPlan('Second', DEFAULT_PARAMS)
    expect(secondId).not.toBeNull()
    expect(deletePlanWithUndo({ ...onlyPlan, id: 'missing-plan' }, t)).toBe(false)
    expect(showActionToastMock).not.toHaveBeenCalled()
  })

  it('deletes the plan and restores + activates it on Undo when the surviving plan is clean', () => {
    const secondId = useSimulationStore.getState().createPlan('Second', {
      ...DEFAULT_PARAMS,
      retirementAge: 63,
    })
    const second = useSimulationStore.getState().plans.find((p) => p.id === secondId)!

    expect(deletePlanWithUndo(second, t)).toBe(true)
    expect(useSimulationStore.getState().plans.some((p) => p.id === secondId)).toBe(false)
    expect(showActionToastMock).toHaveBeenCalledTimes(1)

    const call = showActionToastMock.mock.calls[0][0] as {
      testId: string
      undo: { testId: string; run: () => void }
    }
    expect(call.testId).toBe('plan-deleted-toast')
    expect(call.undo.testId).toBe('plan-deleted-toast-undo')

    call.undo.run()
    const restored = useSimulationStore.getState().plans.find((p) => p.name === 'Second')
    expect(restored).toBeDefined()
    expect(restored?.params.retirementAge).toBe(63)
    expect(useSimulationStore.getState().activePlanId).toBe(restored?.id)
    expect(toastSuccessMock).toHaveBeenCalledWith(
      expect.stringContaining('deleted.restored:'),
      expect.objectContaining({ id: 'plan-restored' })
    )
  })

  it('restores in the background on Undo when the surviving plan has unsaved edits', () => {
    const baseId = useSimulationStore.getState().plans[0].id
    const secondId = useSimulationStore.getState().createPlan('Second', DEFAULT_PARAMS)
    const second = useSimulationStore.getState().plans.find((p) => p.id === secondId)!

    expect(deletePlanWithUndo(second, t)).toBe(true)
    expect(useSimulationStore.getState().activePlanId).toBe(baseId)

    // User starts editing the surviving plan before pressing Undo.
    useSimulationStore.getState().updateParams({ retirementAge: 59 })
    expect(useSimulationStore.getState().isDirty).toBe(true)

    const { undo } = showActionToastMock.mock.calls[0][0] as { undo: { run: () => void } }
    undo.run()

    const state = useSimulationStore.getState()
    expect(state.activePlanId).toBe(baseId)
    expect(state.isDirty).toBe(true)
    expect(state.params.retirementAge).toBe(59)
    expect(state.plans.some((p) => p.name === 'Second')).toBe(true)
    expect(toastSuccessMock).toHaveBeenCalledWith(
      expect.stringContaining('deleted.restoredInBackground:'),
      expect.objectContaining({ id: 'plan-restored' })
    )
  })

  it('restores a deleted working copy as an unsaved draft, separate from the saved plan', () => {
    const id = useSimulationStore.getState().createPlan('Early', DEFAULT_PARAMS)
    const source = useSimulationStore.getState().plans.find((p) => p.id === id)!
    useSimulationStore.getState().updateParams({ retirementAge: 61, endAge: 98 })
    const edited = useSimulationStore.getState().params
    deletePlanWithUndo(source, t)
    showActionToastMock.mock.calls[0][0].undo.run()
    const { plans, activePlanId, params, draftParams, isDirty } = useSimulationStore.getState()
    expect(plans.find((plan) => plan.id === activePlanId)?.params).toEqual(source.params)
    expect(params).toEqual(edited)
    expect(draftParams).toEqual(edited)
    expect(isDirty).toBe(true)
  })

  it('uses the latest stored values and never activates a restored background plan', () => {
    const source = useSimulationStore.getState().plans[0]
    useSimulationStore.getState().updateParams({ retirementAge: 65 })
    useSimulationStore.getState().savePlanDraft()
    const next = useSimulationStore.getState().createPlan('Second', DEFAULT_PARAMS)
    deletePlanWithUndo(source, t)
    showActionToastMock.mock.calls[0][0].undo.run()
    const state = useSimulationStore.getState()
    expect(state.activePlanId).toBe(next)
    const restored = state.plans.find((plan) => plan.id !== next)
    expect(restored?.params.retirementAge).toBe(65)
    expect(restored?.nameKey).toBe(source.nameKey)
  })

  it('lets the reader retry an Undo without overwriting a second draft', () => {
    const id = useSimulationStore.getState().createPlan('Early', DEFAULT_PARAMS)
    const source = useSimulationStore.getState().plans.find((p) => p.id === id)!
    useSimulationStore.getState().updateParams({ retirementAge: 61 })
    const guard = jest.fn()
    deletePlanWithUndo(source, t, undefined, guard)
    useSimulationStore.getState().updateParams({ retirementAge: 62 })
    showActionToastMock.mock.calls[0][0].undo.run()
    expect(guard).toHaveBeenCalledTimes(1)
    expect(useSimulationStore.getState().params.retirementAge).toBe(62)
    expect(useSimulationStore.getState().plans).toHaveLength(1)
    guard.mock.calls[0][0].cancel()
    showActionToastMock.mock.calls[1][0].undo.run()
    expect(guard).toHaveBeenCalledTimes(2)
    useSimulationStore.getState().savePlanDraft()
    guard.mock.calls[1][0].resume()
    const { plans, activePlanId, params, isDirty } = useSimulationStore.getState()
    expect(plans.find((plan) => plan.id !== activePlanId)?.params.retirementAge).toBe(62)
    expect(plans.find((plan) => plan.id === activePlanId)?.params.retirementAge).toBe(60)
    expect(params.retirementAge).toBe(61)
    expect(isDirty).toBe(true)
  })

  it('does not re-prompt for an item committed synchronously in the confirmation', () => {
    const id = useSimulationStore.getState().createPlan('Early', DEFAULT_PARAMS)
    const source = useSimulationStore.getState().plans.find((p) => p.id === id)!
    useSimulationStore.getState().updateParams({ retirementAge: 61 })
    const guard = jest.fn()
    // The form ref remains mounted until React has rendered the save.
    deletePlanWithUndo(source, t, () => true, guard)
    showActionToastMock.mock.calls[0][0].undo.run()
    expect(guard).toHaveBeenCalledTimes(1)
    useSimulationStore.getState().updateParams({ retirementAge: 62 })
    useSimulationStore.getState().savePlanDraft()
    guard.mock.calls[0][0].resume()
    expect(guard).toHaveBeenCalledTimes(1)
    expect(useSimulationStore.getState().params.retirementAge).toBe(61)
  })

  it('keeps recovery available if the plan list has filled up after a deletion', () => {
    const id = useSimulationStore.getState().createPlan('Early', DEFAULT_PARAMS)
    const source = useSimulationStore.getState().plans.find((p) => p.id === id)!
    deletePlanWithUndo(source, t)
    for (let i = 1; i < MAX_PLANS; i++) {
      useSimulationStore.getState().createPlan('Next ' + i, DEFAULT_PARAMS, { activate: false })
    }
    showActionToastMock.mock.calls[0][0].undo.run()
    expect(showActionToastMock).toHaveBeenCalledTimes(2)
    expect(useSimulationStore.getState().plans).toHaveLength(MAX_PLANS)
    useSimulationStore.getState().deletePlan(useSimulationStore.getState().plans[1].id)
    showActionToastMock.mock.calls[1][0].undo.run()
    expect(useSimulationStore.getState().plans.some((plan) => plan.name === 'Early')).toBe(true)
  })
})
