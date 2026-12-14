/**
 * Field-level range checks and cross-field timeline checks, shared by the setup
 * wizard and the plan editor.
 *
 * These exist because silently clamping an out-of-range entry on blur is a lie:
 * the user typed 150, the store kept 100, and every derived chip on the card
 * carried on describing a plan nobody asked for. The rule here is the opposite —
 * an unusable entry is *never* committed, it stays on screen with a message
 * next to it, and the last value that made sense keeps driving the simulation.
 */

import { parseWholeNumber } from '@/lib/utils/wholeNumber'
import { getNumberSeparators, parsePercentInput } from '@/lib/utils/numberFormat'

/** Why a typed value cannot become the field's value. */
export type RangeIssue = 'invalid' | 'below' | 'above'

export interface RangeBounds {
  integer?: boolean
  min?: number
  max?: number
}

/**
 * What the raw text in a number field currently means.
 *
 * `incomplete` is the important one: an empty box, a lone minus sign or a bare
 * decimal point is somebody mid-keystroke, not an error to shout about.
 */
export type DraftParse =
  | { kind: 'incomplete' }
  | { kind: 'invalid' }
  | { kind: 'number'; value: number }

const INCOMPLETE_DRAFTS = new Set(['', '-', '−', '.', ',', '-.', '-,', '−.', '−,', '+'])

/**
 * Turns the text in a number input into one of the three things it can be.
 *
 * `parse` lets a grouped field ("630.000") hand over its own locale-aware
 * parser; without one this is plain `Number()`.
 */
export function parseNumericDraft(raw: string, parse?: (value: string) => number): DraftParse {
  const trimmed = raw.trim()
  if (INCOMPLETE_DRAFTS.has(trimmed)) return { kind: 'incomplete' }

  const parsed = parse ? parse(trimmed) : Number(trimmed)
  if (!Number.isFinite(parsed)) return { kind: 'invalid' }
  return { kind: 'number', value: parsed }
}

/** `null` when the value is inside the bounds. */
export function checkRange(value: number, bounds: RangeBounds): RangeIssue | null {
  if (bounds.integer && !Number.isInteger(value)) return 'invalid'
  if (bounds.min !== undefined && value < bounds.min) return 'below'
  if (bounds.max !== undefined && value > bounds.max) return 'above'
  return null
}

/**
 * The single verdict a number field needs: `null` means "commit this", anything
 * else means "keep showing what they typed and say why it was refused".
 */
export function evaluateNumericDraft(
  raw: string,
  bounds: RangeBounds,
  parse?: (value: string) => number
): { issue: RangeIssue | null; value: number | null } {
  const parsed = parseNumericDraft(raw, parse)
  if (parsed.kind === 'incomplete') return { issue: null, value: null }
  if (parsed.kind === 'invalid') return { issue: 'invalid', value: null }

  const issue = checkRange(parsed.value, bounds)
  return { issue, value: issue === null ? parsed.value : null }
}

// Accept an ungrouped count or one copied from the localised label.
// A decimal in the same position in the other language is not a group.
function parseRunCount(raw: string, locale: string) {
  const text = raw.trim()
  const grouped = /^[1-9]\d{0,2}[.,]\d{3}$/.test(text)
  return parseWholeNumber(grouped ? text.replace(getNumberSeparators(locale).group, '') : text)
}

export type SliderEntryKind = 'age' | 'percent' | 'count'

/** The typed value can fall between slider ticks. Reject extra precision
 * instead of silently rounding or applying the slider's step. */
export function sliderEntryValue(
  raw: string,
  bounds: { min: number; max: number },
  type: SliderEntryKind,
  locale = 'en'
): number | null {
  const parse =
    type === 'age'
      ? parseWholeNumber
      : type === 'count'
        ? (text: string) => parseRunCount(text, locale)
        : parsePercentInput
  const { value } = evaluateNumericDraft(raw, bounds, parse)
  return value !== null && Math.round(value * 100) / 100 === value ? value : null
}

export const LAST_RETIREMENT_AGE = 100

/**
 * True once a parameter set says enough to be worth simulating for a preview.
 *
 * Below this bar the wizard asks for inputs: reporting "0% success"
 * to somebody who has filled in two fields of step one is noise, not feedback.
 */
export function isPreviewable(params: {
  currentAge: number
  retirementAge: number
  endAge: number
  currentAssets: number
  annualSavings: number
}): boolean {
  return (
    Number.isFinite(params.currentAge) &&
    params.currentAge < params.retirementAge &&
    params.retirementAge <= LAST_RETIREMENT_AGE &&
    params.retirementAge < params.endAge &&
    params.currentAssets + params.annualSavings > 0
  )
}

/** The ages that have to agree with each other for a plan to mean anything. */
export interface TimelineAges {
  currentAge: number
  retirementAge: number
  legalRetirementAge: number
  endAge: number
}

/**
 * Allow every retirement year the plan can use. When another input makes
 * the current selection invalid, keep it under the thumb until the reader
 * corrects it. Radix needs a non-zero span even on a disabled scale.
 */
export function retirementSliderRange({ currentAge, retirementAge, endAge }: TimelineAges) {
  const first = currentAge + 1
  const last = Math.min(endAge - 1, LAST_RETIREMENT_AGE)
  const max = Math.max(last, retirementAge)
  return {
    entryBounds: { min: first, max: last },
    min: Math.min(first, retirementAge, max - 1),
    max,
    disabled: first > last || (first === last && retirementAge === first),
    accept: (age: number) => (first > last ? retirementAge : Math.max(first, Math.min(last, age))),
  }
}

export type TimelineIssueId =
  | 'retirementAfterCurrent'
  | 'horizonAfterRetirement'
  | 'retirementAboveLimit'
  | 'retirementAfterLegal'

export interface TimelineIssue {
  id: TimelineIssueId
  /** `error` breaks the projection; `warning` is merely unusual. */
  severity: 'error' | 'warning'
  /** DOM ids of the fields the message is about, for focus and highlighting. */
  fields: TimelineField[]
}

export type TimelineField = 'currentAge' | 'retirementAge' | 'legalRetirementAge' | 'endAge'

/**
 * Cross-field checks over the four ages.
 *
 * Ordered hardest-first so a callout that shows only the top issue still shows
 * the one that actually stops the plan from being simulable.
 */
export function timelineIssues(ages: TimelineAges): TimelineIssue[] {
  const issues: TimelineIssue[] = []

  if (ages.retirementAge <= ages.currentAge) {
    issues.push({
      id: 'retirementAfterCurrent',
      severity: 'error',
      fields: ['currentAge', 'retirementAge'],
    })
  }

  // The engine caps retirement at 100. An older plan may have a later
  // date even when the ages appear to be in chronological order.
  if (ages.retirementAge > LAST_RETIREMENT_AGE) {
    issues.push({ id: 'retirementAboveLimit', severity: 'error', fields: ['retirementAge'] })
  }

  if (ages.endAge <= ages.retirementAge) {
    issues.push({
      id: 'horizonAfterRetirement',
      severity: 'error',
      fields: ['retirementAge', 'endAge'],
    })
  }

  // Retiring after the statutory age is legal and occasionally deliberate, so
  // this is a plausibility nudge rather than a refusal.
  if (ages.retirementAge > ages.legalRetirementAge) {
    issues.push({
      id: 'retirementAfterLegal',
      severity: 'warning',
      fields: ['retirementAge', 'legalRetirementAge'],
    })
  }

  return issues
}

/** Link to an editable field. The retirement picker is disabled when
 * the horizon leaves no room. At the model limit even a later end
 * cannot make space, so check the current age first. */
export function timelineRepair(ages: TimelineAges) {
  if (!hasTimelineErrors(ages)) return null
  const {
    entryBounds: { min, max },
  } = retirementSliderRange(ages)
  if (min > LAST_RETIREMENT_AGE) return 'currentAge'
  if (min > max) return 'endAge'
  if (ages.retirementAge > LAST_RETIREMENT_AGE) return 'retirementAge'
  if (ages.endAge <= ages.retirementAge) return 'endAge'
  return 'retirementAge'
}

export const PLAN_END_RANGE = { min: 65, max: 110 } as const

/**
 * Offer a single edit with an explicit value. Never infer a different
 * current age. When the horizon is too short for any retirement year,
 * extending it is a separate choice from setting a new retirement age.
 */
export function timelineCorrection(ages: TimelineAges) {
  const field = timelineRepair(ages)
  if (!field) return null
  const { min, max } = retirementSliderRange(ages).entryBounds
  if (field === 'currentAge') return { field, age: null } as const
  if (field === 'endAge') {
    // For an unsupported later start the next step is to choose a
    // retirement year. Never offer an end beyond the editor's range.
    const start = Math.min(ages.retirementAge, LAST_RETIREMENT_AGE)
    return { field, age: Math.max(PLAN_END_RANGE.min, start + 1, min + 1) } as const
  }
  if (ages.retirementAge > LAST_RETIREMENT_AGE) return { field, age: max, max } as const
  return { field, age: min, max } as const
}

/** True when nothing about the timeline is outright broken. */
export function hasTimelineErrors(ages: TimelineAges): boolean {
  return timelineIssues(ages).some((issue) => issue.severity === 'error')
}
