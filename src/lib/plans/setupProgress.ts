export const STEP_KEYS = ['personal', 'assets', 'expenses', 'market'] as const

type Progress = { currentStep: number; completed: number[] }
type StoredProgress = {
  planId?: unknown
  currentStep?: unknown
  completed?: unknown
  other?: unknown
}

function isProgress(value: unknown): value is StoredProgress {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function entries(raw: string | null): StoredProgress[] {
  if (!raw) return []
  try {
    const saved: unknown = JSON.parse(raw)
    if (!isProgress(saved)) return []
    return Array.isArray(saved.other) ? [saved, ...saved.other.filter(isProgress)] : [saved]
  } catch {
    return []
  }
}

function validSteps(saved: StoredProgress | undefined, stepCount: number): Progress | null {
  if (!saved) return null
  const { currentStep, completed } = saved
  if (typeof currentStep !== 'number' || !Number.isInteger(currentStep)) return null
  const valid = Array.isArray(completed)
    ? completed.filter(
        (step): step is number => Number.isInteger(step) && step >= 0 && step < stepCount
      )
    : []
  return {
    currentStep: Math.max(0, Math.min(currentStep, Math.max(0, stepCount - 1))),
    completed: [...new Set(valid)],
  }
}

export function parseSetupProgress(raw: string | null, stepCount: number, planId?: string) {
  const all = entries(raw)
  // Older saves have a single bookmark and may predate plan IDs.
  const saved =
    !planId || all[0]?.planId === undefined ? all[0] : all.find((row) => row.planId === planId)
  return validSteps(saved, stepCount)
}

/** The most recently visited plan keeps the original top-level fields.
 * Retain only bookmarks for plans still here. Finishing removes just the
 * current one, and a legacy bookmark without an ID belongs only to it. */
export function updateSetupProgress(
  raw: string | null,
  planId: string,
  current: Progress | null,
  plans: readonly { id: string }[]
): string | null {
  const saved = entries(raw)
  const keep = plans.flatMap(({ id }) => {
    if (id === planId) return []
    const progress = validSteps(
      saved.find((row) => row.planId === id),
      STEP_KEYS.length
    )
    return progress ? [{ planId: id, ...progress }] : []
  })
  if (current) keep.unshift({ planId, ...current })
  const [first, ...other] = keep
  return first ? JSON.stringify({ ...first, other: other.length ? other : undefined }) : null
}

export function parseSetupProgressStep(savedProgress: string | null, stepCount: number) {
  return parseSetupProgress(savedProgress, stepCount)?.currentStep ?? null
}
