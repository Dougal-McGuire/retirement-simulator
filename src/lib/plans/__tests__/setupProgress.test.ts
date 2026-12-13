import { updateSetupProgress, parseSetupProgress, parseSetupProgressStep } from '../setupProgress'

describe('parseSetupProgressStep', () => {
  const stepCount = 4

  it('returns null for missing or malformed cached progress', () => {
    expect(parseSetupProgressStep(null, stepCount)).toBeNull()
    expect(parseSetupProgressStep('not-json', stepCount)).toBeNull()
    expect(parseSetupProgressStep('[]', stepCount)).toBeNull()
    expect(parseSetupProgressStep('{"currentStep":"1"}', stepCount)).toBeNull()
    expect(parseSetupProgressStep('{"currentStep":1.5}', stepCount)).toBeNull()
  })

  it('clamps integer cached progress into the setup step range', () => {
    expect(parseSetupProgressStep('{"currentStep":-1}', stepCount)).toBe(0)
    expect(parseSetupProgressStep('{"currentStep":2}', stepCount)).toBe(2)
    expect(parseSetupProgressStep('{"currentStep":99}', stepCount)).toBe(3)
  })

  it('resumes the matching plan without treating skipped steps as completed', () => {
    const saved = JSON.stringify({
      planId: 'original',
      currentStep: 3,
      completed: [0, 0, '2', -1, 4],
    })
    expect(parseSetupProgress(saved, 4, 'original')).toEqual({ currentStep: 3, completed: [0] })
    expect(parseSetupProgress(saved, 4, 'copy')).toBeNull()
    // Older versions stored only the step number.
    expect(parseSetupProgress('{"currentStep":2}', 4, 'original')).toEqual({
      currentStep: 2,
      completed: [],
    })
  })
})

describe('keeping setup progress per plan', () => {
  const first = { currentStep: 2, completed: [0] }
  const second = { currentStep: 3, completed: [0, 1] }
  const plans = [{ id: 'one' }, { id: 'two' }]
  const previous = JSON.stringify({ ...first, planId: 'one', timestamp: 17 })
  const both = () => updateSetupProgress(previous, 'two', second, plans)

  it('keeps visited and completed steps separate, including the former single recording', () => {
    expect(parseSetupProgress(both(), 4, 'one')).toEqual(first)
    expect(parseSetupProgress(both(), 4, 'two')).toEqual(second)
    expect(parseSetupProgress(both(), 4, 'three')).toBeNull()
    expect(parseSetupProgressStep(both(), 4)).toBe(3)
  })
  it('replaces only the chosen plan and clears the key after the last finish', () => {
    const updated = updateSetupProgress(both(), 'one', { currentStep: 1, completed: [] }, plans)
    expect(parseSetupProgressStep(updated, 4)).toBe(1)
    const left = updateSetupProgress(updated, 'one', null, plans)
    expect(parseSetupProgress(left, 4, 'one')).toBeNull()
    expect(parseSetupProgress(left, 4, 'two')).toEqual(second)
    expect(updateSetupProgress(left, 'two', null, plans)).toBeNull()
  })
  it('drops removed plans and extra data, filters malformed entries, and can restart from corrupt storage', () => {
    const odd = JSON.stringify({
      planId: 'one',
      ...first,
      other: [
        { planId: 'two', currentStep: 8, completed: [0, 1, 1, 17], note: 'not needed' },
        null,
      ],
    })
    expect(parseSetupProgress(odd, 4, 'two')).toEqual(second)
    const clean = updateSetupProgress(odd, 'one', first, plans)
    expect(clean).not.toContain('not needed')
    const one = updateSetupProgress(clean, 'one', first, [{ id: 'one' }])
    expect(parseSetupProgress(one, 4, 'two')).toBeNull()
    expect(parseSetupProgress(updateSetupProgress('!!', 'two', second, plans), 4, 'two')).toEqual(
      second
    )
  })
  it('does not duplicate a legacy progress entry without a plan ID onto another plan', () => {
    const unscoped = JSON.stringify(first)
    expect(parseSetupProgress(unscoped, 4, 'one')).toEqual(first)
    const upgraded = updateSetupProgress(unscoped, 'one', first, plans)
    expect(parseSetupProgress(upgraded, 4, 'two')).toBeNull()
  })
})
