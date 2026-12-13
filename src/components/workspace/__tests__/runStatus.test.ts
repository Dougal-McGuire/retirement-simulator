import { projectionIssue, deriveRunStatus, type RunInputs } from '../useRunStatus'

const current: RunInputs = {
  loading: false,
  pending: false,
  suspended: false,
  stale: false,
  hasResults: true,
  error: null,
  holding: false,
}

describe('deriveRunStatus', () => {
  it('keeps Recalculate quiet while results are current', () => {
    expect(deriveRunStatus(current)).toEqual({ status: 'updated', needsRun: false })
  })

  it('reports running while a run is in flight, queued or held for legibility', () => {
    expect(deriveRunStatus({ ...current, loading: true })).toEqual({
      status: 'running',
      needsRun: false,
    })
    // A queued auto-run fires within the debounce: not stale, just about to run.
    expect(deriveRunStatus({ ...current, pending: true, stale: true })).toEqual({
      status: 'running',
      needsRun: false,
    })
    expect(deriveRunStatus({ ...current, holding: true }).status).toBe('running')
  })

  it('asks for a recalculation only when auto-run is suspended with stale results', () => {
    expect(deriveRunStatus({ ...current, pending: true, suspended: true, stale: true })).toEqual({
      status: 'stale',
      needsRun: true,
    })
  })

  it('asks for a recalculation after a failed run but not for plan-list errors', () => {
    expect(deriveRunStatus({ ...current, error: 'Simulation failed' }).needsRun).toBe(true)
    expect(deriveRunStatus({ ...current, error: 'planLimitReached' }).needsRun).toBe(false)
  })

  it('treats a missing result as empty and runnable', () => {
    expect(deriveRunStatus({ ...current, hasResults: false })).toEqual({
      status: 'empty',
      needsRun: true,
    })
  })
})

describe('an interrupted working-copy calculation', () => {
  const failed = { ...current, error: 'Worker stopped' }
  it('distinguishes an earlier draft from a missing result', () => {
    expect(projectionIssue({ ...failed, stale: true })).toBe('outdated')
    expect(projectionIssue({ ...failed, hasResults: false })).toBe('missing')
  })
  it('leaves a matching result usable and ignores unrelated plan errors', () => {
    expect(projectionIssue(failed)).toBeNull()
    expect(projectionIssue({ ...failed, stale: true, error: 'planLimitReached' })).toBeNull()
    expect(projectionIssue({ ...current, hasResults: false })).toBeNull()
  })
  it('does not present a failure instead of an active calculation', () => {
    expect(projectionIssue({ ...failed, stale: true, loading: true })).toBeNull()
    expect(projectionIssue({ ...failed, stale: true, pending: true })).toBeNull()
  })
})
