import { observedSuccessPercent } from './context'
import type { ShortfallDetails, SimulationResults } from '@/types'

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

export function budgetOutcome({ params, shortfallDetails }: SimulationResults) {
  return measuredBudget(params.lifestyleFloorMonthlyReal, shortfallDetails)
}

function measuredBudget(target: number, shortfallDetails: SimulationResults['shortfallDetails']) {
  if (
    !Number.isFinite(target) ||
    target <= 0 ||
    !shortfallDetails?.lifestyle ||
    !Number.isSafeInteger(shortfallDetails.paths) ||
    shortfallDetails.paths <= 0
  )
    return null
  const { paths, lifestyle } = shortfallDetails
  const held = paths - lifestyle.affectedPaths
  return {
    ...lifestyle,
    target,
    paths,
    held,
    rate: observedSuccessPercent(held, paths),
    breakdown: budgetBreakdown(shortfallDetails),
  }
}

export function startingBudgetOutcome(details: ShortfallDetails) {
  const start = details.startingBudget
  if (!start || details.lifestyle) return null
  return measuredBudget(start.target, {
    ...details,
    lifestyle: start.summary,
    fundedPathsBelowLifestyleFloor: start.fundedBelow,
  })
}

/** The result page uses the full run. Without a minimum, show the
 * starting reference, keeping the minimum and its statistics unset. */
export function reportedBudget(result: SimulationResults) {
  const { shortfallDetails: details, params } = result
  const budget =
    details && !params.lifestyleFloorMonthlyReal
      ? startingBudgetOutcome(details)
      : budgetOutcome(result)
  return budget?.breakdown ? budget : null
}

/** The share of paths the headline speaks for: "in 9 of 10 paths". */
export const DEPENDABLE_SHARE = 90

/**
 * What the success rate leaves out. A flexible rule keeps the money lasting by
 * spending less, so a plan can succeed on a fraction of its budget. This is
 * the monthly amount for everyday spending that nine in ten paths kept up in
 * every retirement year, next to the amount the plan asks for.
 */
export function dependableSpending(details: ShortfallDetails | undefined, floor: number) {
  if (!details) return null
  const minimum = floor > 0
  const { startingBudget, lifestyle } = details
  const target = minimum ? floor : startingBudget?.target
  const level = (minimum ? lifestyle?.levels : startingBudget?.levels)?.find(
    ({ percent }) => percent === DEPENDABLE_SHARE
  )
  if (!level || !target || !Number.isFinite(target)) return null
  const amount = level.cents / 100
  // The level is a whole cent, rounded down from what the paths really paid.
  return { amount, target, minimum, met: amount >= Math.floor(target * 100) / 100 }
}
