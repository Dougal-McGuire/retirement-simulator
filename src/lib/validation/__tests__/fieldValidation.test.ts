import {
  checkRange,
  evaluateNumericDraft,
  hasTimelineErrors,
  parseNumericDraft,
  retirementSliderRange,
  sliderEntryValue,
  isPreviewable,
  timelineCorrection,
  timelineIssues,
  timelineRepair,
} from '@/lib/validation/fieldValidation'
import { DEFAULT_PARAMS } from '@/types'

describe('timelineCorrection', () => {
  const base = { currentAge: 55, retirementAge: 60, endAge: 90, legalRetirementAge: 67 }
  it('leaves valid and unusual dates alone and never decides a current age', () => {
    expect(timelineCorrection(base)).toBeNull()
    expect(timelineCorrection({ ...base, retirementAge: 76 })).toBeNull()
    expect(timelineCorrection({ ...base, currentAge: 100 })).toEqual({
      field: 'currentAge',
      age: null,
    })
  })
  it('offers just one dated edit, including the end of a plan that currently has no possible retirement age', () => {
    expect(timelineCorrection({ ...base, currentAge: 63 })).toEqual({
      field: 'retirementAge',
      age: 64,
      max: 89,
    })
    expect(timelineCorrection({ ...base, currentAge: 89 })).toEqual({ field: 'endAge', age: 91 })
    expect(timelineCorrection({ ...base, currentAge: 89, endAge: 91 })).toEqual({
      field: 'retirementAge',
      age: 90,
      max: 90,
    })
    expect(timelineCorrection({ ...base, endAge: 60 })).toEqual({ field: 'endAge', age: 65 })
    expect(timelineCorrection({ ...base, currentAge: 99, endAge: 75 })).toEqual({
      field: 'endAge',
      age: 101,
    })
    expect(timelineCorrection({ ...base, retirementAge: 100 })).toEqual({
      field: 'endAge',
      age: 101,
    })
  })
  it('only offers end and retirement ages the editor accepts, including for previously stored plans', () => {
    const past = { ...base, retirementAge: 104, endAge: 110 }
    expect(timelineIssues(past)).toContainEqual({
      id: 'retirementAboveLimit',
      severity: 'error',
      fields: ['retirementAge'],
    })
    expect(isPreviewable({ ...past, currentAssets: 100000, annualSavings: 1000 })).toBe(false)
    expect(timelineCorrection(past)).toEqual({ field: 'retirementAge', age: 100, max: 100 })
    expect(timelineCorrection({ ...past, endAge: 90 })).toEqual({
      field: 'retirementAge',
      age: 89,
      max: 89,
    })
    expect(
      timelineCorrection({ ...past, currentAge: 99, retirementAge: 120, endAge: 100 })
    ).toEqual({ field: 'endAge', age: 101 })
  })
})

describe('retirementSliderRange', () => {
  it('lets the editor revisit every applicable age in a comparison', () => {
    const range = retirementSliderRange({
      ...DEFAULT_PARAMS,
      currentAge: 35,
      retirementAge: 76,
      endAge: 92,
    })
    expect([range.min, range.max]).toEqual([36, 91])
    expect(range.accept(75)).toBe(75)
    expect(retirementSliderRange({ ...DEFAULT_PARAMS, endAge: 110 }).max).toBe(100)
  })

  it('keeps a conflicting age visible until an edit moves it inside the plan', () => {
    const range = retirementSliderRange({
      ...DEFAULT_PARAMS,
      currentAge: 68,
      retirementAge: 60,
      endAge: 70,
    })
    expect(range.min).toBe(60)
    expect(range.accept(61)).toBe(69)
    expect(range.disabled).toBe(false)
    const fixed = retirementSliderRange({
      ...DEFAULT_PARAMS,
      currentAge: 68,
      retirementAge: 69,
      endAge: 70,
    })
    expect(fixed.min).toBeLessThan(fixed.max)
    expect(fixed.disabled).toBe(true)
    expect(retirementSliderRange({ ...DEFAULT_PARAMS, currentAge: 98, endAge: 90 }).disabled).toBe(
      true
    )
  })
})

describe('parseNumericDraft', () => {
  it.each(['', '   ', '-', '−', '.', ',', '-.', '−.', '+'])(
    'treats %p as still being typed',
    (raw) => {
      expect(parseNumericDraft(raw)).toEqual({ kind: 'incomplete' })
    }
  )

  it.each(['abc', '12abc', '1.2.3'])('rejects %p as not a number', (raw) => {
    expect(parseNumericDraft(raw)).toEqual({ kind: 'invalid' })
  })

  it('parses plain numbers, including negatives and decimals', () => {
    expect(parseNumericDraft('42')).toEqual({ kind: 'number', value: 42 })
    expect(parseNumericDraft('-3.5')).toEqual({ kind: 'number', value: -3.5 })
  })

  it('uses a supplied parser for grouped input', () => {
    const parse = (raw: string) => Number(raw.replace(/\./g, ''))
    expect(parseNumericDraft('630.000', parse)).toEqual({ kind: 'number', value: 630000 })
  })
})

describe('checkRange', () => {
  it('accepts the bounds themselves', () => {
    expect(checkRange(16, { min: 16, max: 100 })).toBeNull()
    expect(checkRange(100, { min: 16, max: 100 })).toBeNull()
  })

  it('names which side was breached', () => {
    expect(checkRange(15, { min: 16, max: 100 })).toBe('below')
    expect(checkRange(101, { min: 16, max: 100 })).toBe('above')
  })

  it('ignores an absent bound', () => {
    expect(checkRange(-5, { min: undefined, max: 100 })).toBeNull()
    expect(checkRange(1e9, { min: 0 })).toBeNull()
  })
})

describe('evaluateNumericDraft', () => {
  const ageBounds = { min: 16, max: 100 }

  it('only accepts whole ages while allowing fractional percentages', () => {
    const ages = { ...ageBounds, integer: true }
    expect(evaluateNumericDraft('60.5', ages)).toEqual({ issue: 'invalid', value: null })
    expect(evaluateNumericDraft('60.0', ages)).toEqual({ issue: null, value: 60 })
    expect(evaluateNumericDraft('2.5', { min: 0 })).toEqual({ issue: null, value: 2.5 })
  })

  it('commits a value inside the range', () => {
    expect(evaluateNumericDraft('42', ageBounds)).toEqual({ issue: null, value: 42 })
  })

  it('refuses an out-of-range value instead of clamping it', () => {
    // The regression this whole module exists for: typing 150 used to become
    // 100 on blur with nothing said about it.
    expect(evaluateNumericDraft('150', ageBounds)).toEqual({ issue: 'above', value: null })
    expect(evaluateNumericDraft('3', ageBounds)).toEqual({ issue: 'below', value: null })
  })

  it('stays quiet while the field is empty', () => {
    expect(evaluateNumericDraft('', ageBounds)).toEqual({ issue: null, value: null })
  })

  it('flags text that is not a number', () => {
    expect(evaluateNumericDraft('sixty', ageBounds)).toEqual({ issue: 'invalid', value: null })
  })
})

describe('timelineIssues', () => {
  const base = { currentAge: 40, retirementAge: 63, legalRetirementAge: 67, endAge: 90 }

  it('points to an editable field even when the retirement scale cannot move', () => {
    expect(timelineRepair(base)).toBeNull()
    expect(timelineRepair({ ...base, retirementAge: 70 })).toBeNull()
    expect(timelineRepair({ ...base, currentAge: 63 })).toBe('retirementAge')
    expect(timelineRepair({ ...base, currentAge: 88 })).toBe('retirementAge')
    expect(timelineRepair({ ...base, retirementAge: 90 })).toBe('endAge')
    expect(timelineRepair({ ...base, currentAge: 89 })).toBe('endAge')
    expect(timelineRepair({ ...base, currentAge: 100, endAge: 110 })).toBe('currentAge')
  })

  it('is silent for a coherent timeline', () => {
    expect(timelineIssues(base)).toEqual([])
    expect(hasTimelineErrors(base)).toBe(false)
  })

  it('flags a retirement age at or before today', () => {
    const issues = timelineIssues({ ...base, currentAge: 63 })
    expect(issues.map((issue) => issue.id)).toContain('retirementAfterCurrent')
    expect(hasTimelineErrors({ ...base, currentAge: 63 })).toBe(true)
  })

  it('flags the exact case from the audit: current age 100 against a horizon of 90', () => {
    const issues = timelineIssues({ ...base, currentAge: 100, endAge: 90 })
    expect(issues.map((issue) => issue.id)).toEqual(['retirementAfterCurrent'])
    expect(issues.every((issue) => issue.severity === 'error')).toBe(true)
  })

  it('reports both breaches when the whole timeline collapses', () => {
    const issues = timelineIssues({ ...base, currentAge: 100, retirementAge: 65, endAge: 64 })
    expect(issues.map((issue) => issue.id)).toEqual([
      'retirementAfterCurrent',
      'horizonAfterRetirement',
    ])
  })

  it('flags a horizon that does not outlast retirement', () => {
    expect(timelineIssues({ ...base, endAge: 63 }).map((i) => i.id)).toContain(
      'horizonAfterRetirement'
    )
  })

  it('treats retiring after the statutory age as a warning, not an error', () => {
    const issues = timelineIssues({ ...base, retirementAge: 69, legalRetirementAge: 67 })
    expect(issues).toEqual([
      {
        id: 'retirementAfterLegal',
        severity: 'warning',
        fields: ['retirementAge', 'legalRetirementAge'],
      },
    ])
    expect(hasTimelineErrors({ ...base, retirementAge: 69, legalRetirementAge: 67 })).toBe(false)
  })

  it('names the fields each message is about', () => {
    const issue = timelineIssues({ ...base, endAge: 60 }).find(
      (entry) => entry.id === 'horizonAfterRetirement'
    )
    expect(issue?.fields).toEqual(['retirementAge', 'endAge'])
  })

  it('passes the shipped defaults', () => {
    expect(timelineIssues(DEFAULT_PARAMS)).toEqual([])
  })
})

describe('exact slider input', () => {
  const ageRange = retirementSliderRange({
    ...DEFAULT_PARAMS,
    currentAge: 65,
    retirementAge: 60,
    endAge: 90,
  })
  it('uses the valid years even while the slider still shows an unavailable age', () => {
    expect(ageRange.min).toBe(60)
    expect(ageRange.entryBounds).toEqual({ min: 66, max: 89 })
    expect(sliderEntryValue('60', ageRange.entryBounds, 'age')).toBeNull()
    expect(sliderEntryValue(' 66 ', ageRange.entryBounds, 'age')).toBe(66)
    expect(sliderEntryValue('89', ageRange.entryBounds, 'age')).toBe(89)
    expect(sliderEntryValue('90', ageRange.entryBounds, 'age')).toBeNull()
  })
  it.each(['', '66.0', '6.7e1', '67%', '-67', '0x42'])('refuses a malformed age %s', (raw) => {
    expect(sliderEntryValue(raw, ageRange.entryBounds, 'age')).toBeNull()
  })
  it.each([
    ['7.37', 7.37],
    ['7,37 %', 7.37],
    ['7,370', 7.37],
    ['12', 12],
    ['3 %', 3],
    ['12,01', null],
    ['7,375', null],
    ['7.3.0', null],
    ['12e0', null],
    ['', null],
    ['%', null],
  ] as const)('checks a pasted percentage %s without silently rounding', (raw, value) => {
    expect(sliderEntryValue(raw, { min: 3, max: 12 }, 'percent')).toBe(value)
  })
})
describe('simulation count in setup', () => {
  it.each([
    ['100', 'en', 100],
    [' 123 ', 'de', 123],
    ['10,000', 'en', 10000],
    ['10.000', 'de', 10000],
    ['1.234', 'de', 1234],
    ['1,234', 'en', 1234],
    ['1.234', 'en', null],
    ['1,234', 'de', null],
    ['1,0,00', 'en', null],
    ['99', 'de', null],
    ['10001', 'en', null],
    ['220.5', 'en', null],
    ['200%', 'en', null],
    ['2e2', 'de', null],
    ['', 'en', null],
  ] as const)('checks the entire count %s in %s', (raw, locale, expected) => {
    expect(sliderEntryValue(raw, { min: 100, max: 10000 }, 'count', locale)).toBe(expected)
  })
})
