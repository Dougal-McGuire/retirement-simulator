import { DEFAULT_PARAMS, type SimulationStore } from '@/types'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { runSimulationInClient } from '@/lib/simulation/workerClient'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { reportResults } from '../reportDownload'

jest.mock('@/lib/simulation/workerClient', () => ({ runSimulationInClient: jest.fn() }))

const initial = runMonteCarloSimulation({ ...DEFAULT_PARAMS, simulationRuns: 1 })
const edited = runMonteCarloSimulation({ ...initial.params, retirementAge: 62 })
const next = runMonteCarloSimulation({ ...initial.params, retirementAge: 64 })
const current = jest.spyOn(useSimulationStore, 'getState')
const isolated = jest.mocked(runSimulationInClient)

const open: SimulationStore = {
  ...useSimulationStore.getInitialState(),
  params: edited.params,
  results: initial,
  isLoading: false,
  runSimulation: jest.fn(async () => {}),
}

beforeEach(() => {
  jest.clearAllMocks()
})

afterAll(() => current.mockRestore())

it('reuses the requested result, including one that lands when the pending edit is run', async () => {
  const ready = { ...open, results: edited }
  await expect(reportResults(ready)).resolves.toBe(edited)
  expect(open.runSimulation).not.toHaveBeenCalled()

  current.mockReturnValue(ready)
  await expect(reportResults(open)).resolves.toBe(edited)
  expect(open.runSimulation).toHaveBeenCalledTimes(1)
  expect(isolated).not.toHaveBeenCalled()
})

it('finishes the chosen snapshot when a later edit replaces the workspace result', async () => {
  current.mockReturnValue({ ...open, params: next.params, results: next })
  isolated.mockResolvedValue(edited)
  await expect(reportResults(open)).resolves.toBe(edited)
  expect(isolated).toHaveBeenCalledWith(open.params)
})

it('keeps an in-flight workspace run intact when a separate result is needed', async () => {
  const running = { ...open, isLoading: true }
  current.mockReturnValue(running)
  isolated.mockResolvedValue(edited)
  await expect(reportResults(running)).resolves.toBe(edited)
  expect(open.runSimulation).not.toHaveBeenCalled()
  expect(isolated).toHaveBeenCalledWith(open.params)
})

it('does not export the previous plan when the requested calculation fails', async () => {
  current.mockReturnValue({ ...open, error: 'failed' })
  await expect(reportResults(open)).rejects.toMatchObject({ code: 'render' })
  expect(isolated).not.toHaveBeenCalled()
})
