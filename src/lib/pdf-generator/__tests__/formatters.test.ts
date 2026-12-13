import {
  fmtCurrency,
  fmtInputRate,
  fmtPercent,
  fmtRatioPercent,
  fmtSuccessMetric,
} from '@/lib/pdf-generator/formatters'

describe('de-DE Formatters', () => {
  it('formats currency with schmalem geschützten Leerzeichen', () => {
    expect(fmtCurrency(123456)).toBe('123.456\u202f€')
  })

  it('formats percentages with schmalem Leerzeichen', () => {
    expect(fmtPercent(0.626)).toBe('62,6\u202f%')
  })

  it('creates success metric with korrektem Layout', () => {
    expect(fmtSuccessMetric(313, 500, 0.626)).toBe('313/500 (62,6\u202f%)')
  })
})

describe('fmtRatioPercent', () => {
  it('keeps ratios above 100% intact, unlike fmtPercent', () => {
    // fmtPercent guesses the unit and would read 1.1 as "1.1%".
    expect(fmtPercent(1.1, 0)).toBe('1\u202f%')
    expect(fmtRatioPercent(1.1, 0)).toBe('110\u202f%')
  })

  it('formats fractions for both locales', () => {
    expect(fmtRatioPercent(0.44, 0, 'en-US')).toBe('44%')
    expect(fmtRatioPercent(0.44, 0, 'de-DE')).toBe('44\u202f%')
  })
})

describe('reported inputs', () => {
  it('prints the tested euro amount, including fractional minima', () => {
    expect(fmtCurrency(4200.75, 'de-DE', { cents: 'auto' })).toBe('4.200,75\u202f€')
    expect(fmtCurrency(4200.7, 'en', { cents: 'auto' })).toBe('€4,200.70')
    expect(fmtCurrency(4200, 'en', { cents: 'auto' })).toBe('€4,200')
    expect(fmtCurrency(4200.75, 'en')).toBe('€4,201')
  })
  it('preserves the input precision and the requested minimum places for ordinary rates', () => {
    expect(fmtInputRate(0.0704, 1, 'en')).toBe('7.04%')
    expect(fmtInputRate(0.07, 1)).toBe('7,0\u202f%')
    expect(fmtInputRate(-0.0253, 1)).toBe('-2,53\u202f%')
    expect(fmtInputRate(0.26375, 1, 'en')).toBe('26.375%')
    expect(fmtInputRate(1.02, 0, 'en')).toBe('102%')
    expect(fmtInputRate(0.04, 2, 'en')).toBe('4.00%')
  })
})
