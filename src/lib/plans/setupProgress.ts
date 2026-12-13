export const STEP_KEYS = ['personal', 'assets', 'expenses', 'market'] as const

export const SETUP_PROGRESS_KEY = 'retirement-setup-progress'

type SetupProgress = {
  planId?: unknown
  currentStep?: unknown
  completed?: unknown
}

function isSetupProgress(value: unknown): value is SetupProgress {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseSetupProgress(
  savedProgress: string | null,
  stepCount: number,
  planId?: string
) {
  if (!savedProgress) return null

  let parsed: unknown

  try {
    parsed = JSON.parse(savedProgress)
  } catch {
    return null
  }

  if (!isSetupProgress(parsed)) return null

  const { currentStep, completed } = parsed
  if (planId && parsed.planId !== undefined && parsed.planId !== planId) return null

  if (typeof currentStep !== 'number' || !Number.isInteger(currentStep)) {
    return null
  }

  const maxStepIndex = Math.max(0, stepCount - 1)

  const validSteps = Array.isArray(completed)
    ? completed.filter(
        (step): step is number => Number.isInteger(step) && step >= 0 && step < stepCount
      )
    : []
  return {
    currentStep: Math.max(0, Math.min(currentStep, maxStepIndex)),
    completed: [...new Set(validSteps)],
  }
}

export function parseSetupProgressStep(savedProgress: string | null, stepCount: number) {
  return parseSetupProgress(savedProgress, stepCount)?.currentStep ?? null
}
