import type { ShortfallDetails } from '@/types'

/** The engine counts the intersection directly. Legacy-only failures are
 * part of the funded row, but the result does not say which budget column
 * they belong to. Keep that adjustment separate from the four cells. */
export function budgetBreakdown(details: ShortfallDetails) {
  const {
    paths,
    lifestyle,
    funding,
    bequestOnlyPaths: bequestOnly,
    fundedPathsBelowLifestyleFloor: fundedBelow,
  } = details
  if (!lifestyle || paths <= 0) return null
  const gaps = funding.affectedPaths
  const funded = paths - gaps
  const gapBelow = lifestyle.affectedPaths - fundedBelow
  const counts = {
    fundedHeld: funded - fundedBelow,
    fundedBelow,
    gapHeld: gaps - gapBelow,
    gapBelow,
    funded,
    gaps,
    bequestOnly,
    successful: funded - bequestOnly,
  }
  return Object.values(counts).every((count) => Number.isSafeInteger(count) && count >= 0)
    ? counts
    : null
}
