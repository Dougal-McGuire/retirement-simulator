import type { ShortfallDetails, ShortfallSummary } from '@/types'
import { fmtMonthlyGap } from '../formatters'
import { reportCoverage } from '../insights/spendingCoverage'

const clean: ShortfallSummary = {
  affectedPaths: 0,
  atHorizon: 0,
  medianFirstAge: null,
  medianAffectedYears: null,
  medianMonthlyGapReal: null,
}
const funding = {
  affectedPaths: 45,
  atHorizon: 25,
  medianFirstAge: 68,
  medianAffectedYears: 2,
  medianMonthlyGapReal: 234.51,
}
const lifestyle = {
  affectedPaths: 481,
  atHorizon: 125,
  medianFirstAge: 61,
  medianAffectedYears: 22,
  medianMonthlyGapReal: 535.03,
}
const details: ShortfallDetails = {
  paths: 500,
  bequestOnlyPaths: 55,
  fundedPathsBelowLifestyleFloor: 436,
  funding,
  lifestyle,
}
const options = { details, minimum: 5241.67, runs: 500, endAge: 90, locale: 'de' as const }

describe('spending coverage in the report', () => {
  it('keeps both kinds of monthly gap visible down to a cent and below', () => {
    expect(fmtMonthlyGap(0.001, 'en-US')).toBe('<€0.01')
    expect(fmtMonthlyGap(0.009, 'de-DE')).toBe('<0,01\u202f€')
    expect(fmtMonthlyGap(1, 'en-US')).toBe('€1.00')
    expect(fmtMonthlyGap(101.014, 'de-DE')).toBe('101,01\u202f€')
  })
  it('distinguishes funding, an independent minimum and a separate bequest', () => {
    const panel = reportCoverage(options)!
    expect(panel.title).toContain('90')
    expect(panel.rows.map((r) => [r.label, r.count, r.fraction])).toEqual([
      ['Ausgaben gedeckt', '455 von 500', 455 / 500],
      ['Monatsminimum erreicht', '19 von 500', 19 / 500],
    ])
    expect(panel.note).toContain('436')
    expect(panel.gap).toContain('535,03\u202f€')
    expect(panel.gap).toContain('heutigen Euro')
    expect(panel.gap).toContain('Median')
  })
  it('uses the measured intersection even if some gaps coexisted with a met minimum', () => {
    const panel = reportCoverage({
      ...options,
      locale: 'en',
      details: {
        ...details,
        lifestyle: { ...lifestyle, affectedPaths: 40, atHorizon: 3, medianMonthlyGapReal: 0.001 },
        fundedPathsBelowLifestyleFloor: 11,
      },
    })!
    expect(panel.rows[0].count).toBe('455 of 500')
    expect(panel.rows[1].count).toBe('460 of 500')
    expect(panel.note).toContain('11')
    expect(panel.gap).toContain('<€0.01')
    expect(panel.gap).toContain('today')
  })
  it('shows gaps in the last year separately from any gap when no minimum is active', () => {
    const panel = reportCoverage({
      ...options,
      locale: 'en',
      minimum: 0,
      details: {
        ...details,
        lifestyle: null,
        fundedPathsBelowLifestyleFloor: 0,
      },
    })!
    expect(panel.rows).toHaveLength(1)
    expect(panel.rows[0].count).toBe('455 of 500')
    expect(panel.note).toContain('45')
    expect(panel.note).toContain('25')
    expect(panel.note).toContain('90')
    expect(panel.duration).toEqual({ label: 'Years with a gap (median)', value: '2' })
    expect(panel.gap).toBeNull()
  })
  it('avoids a repeated path count when the same paths all fell short in the final year', () => {
    const panel = reportCoverage({
      ...options,
      minimum: 0,
      details: {
        ...details,
        lifestyle: null,
        fundedPathsBelowLifestyleFloor: 0,
        funding: { ...funding, atHorizon: 45, medianAffectedYears: 2.5 },
      },
    })!
    expect(panel.note.match(/45/g)).toHaveLength(1)
    expect(panel.note).toContain('90')
    expect(panel.duration).toEqual({ label: 'Jahre mit Lücke (Median)', value: '2,5' })
    const clear = reportCoverage({
      ...options,
      minimum: 0,
      details: {
        ...details,
        lifestyle: null,
        fundedPathsBelowLifestyleFloor: 0,
        funding: clean,
      },
    })!
    expect(clear.duration).toBeNull()
  })
  it('counts historical paths and shows no invented median for all-clear runs', () => {
    const panel = reportCoverage({
      ...options,
      runs: 125,
      details: {
        paths: 125,
        funding: clean,
        lifestyle: clean,
        fundedPathsBelowLifestyleFloor: 0,
        bequestOnlyPaths: 0,
      },
    })!
    expect(panel.rows.map((r) => r.count)).toEqual(['125 von 125', '125 von 125'])
    expect(panel.gap).toBeNull()
    expect(panel.note).toContain('jedem')
  })
  it('keeps a zero overlap distinct from no affected paths', () => {
    const panel = reportCoverage({
      ...options,
      locale: 'en',
      details: {
        ...details,
        lifestyle: { ...lifestyle, affectedPaths: 1, atHorizon: 0 },
        fundedPathsBelowLifestyleFloor: 0,
      },
    })!
    expect(panel.note).toContain('also had at least one funding gap')
    expect(panel.rows[1].count).toBe('499 of 500')
  })
  it('omits unsupported, inconsistent or non-integral path counts', () => {
    expect(reportCoverage({ ...options, details: undefined })).toBeNull()
    for (const change of [
      { paths: 0 },
      { paths: 501 },
      { fundedPathsBelowLifestyleFloor: -1 },
      { funding: { ...funding, affectedPaths: 45.01 } },
      { funding: { ...funding, atHorizon: 46 } },
      { lifestyle: { ...lifestyle, affectedPaths: 501 } },
      { lifestyle: { ...lifestyle, affectedPaths: 0 } },
    ])
      expect(reportCoverage({ ...options, details: { ...details, ...change } })).toBeNull()
  })
  it('does not assume a minimum from an amount alone or a summary alone', () => {
    expect(
      reportCoverage({ ...options, details: { ...details, lifestyle: null } })!.rows
    ).toHaveLength(1)
    expect(reportCoverage({ ...options, minimum: 0 })!.rows).toHaveLength(1)
  })
})
