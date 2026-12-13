import { parseSetupProgress, parseSetupProgressStep } from '../setupProgress'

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
