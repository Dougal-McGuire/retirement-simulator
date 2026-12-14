import { getNumberSeparators, parseGroupedNumber } from '../numberFormat'
import { editGroupedNumber, localAmountDraft } from '../groupedEntry'

const en = getNumberSeparators('en')
const de = getNumberSeparators('de')

describe.each([
  ['de', de],
  ['en', en],
] as const)('money entry in %s', (locale, separators) => {
  test.each([
    ['4200,75', 4200.75],
    ['4200.75', 4200.75],
    ['€4,200.75', 4200.75],
    ['4.200,75 €', 4200.75],
    ['39.00', 39],
    ['39,00', 39],
    ['EUR 1 200,50', 1200.5],
    ['1\u202f250\u00a0000.50 €', 1250000.5],
    ['1,234,567.89', 1234567.89],
    ['1.234.567,89', 1234567.89],
    ['1,234,567', 1234567],
    ['1.234.567', 1234567],
    ['−750', -750],
    ['− EUR 4.200,50', -4200.5],
    ['€ − 4,200.50', -4200.5],
    ['+ 470,00 EUR', 470],
    ['−1.234,56 €', -1234.56],
    ['-0,01', -0.01],
    ['.25', 0.25],
    [',75', 0.75],
    ['0', 0],
  ] as const)('reads %s in euros', (raw, value) => {
    expect(parseGroupedNumber(raw, separators, 2)).toBe(value)
  })
  test.each([
    '',
    ' ',
    '−',
    'e',
    '12e3',
    '1.2.3',
    '1,2,3',
    '3,40.5',
    '2.1,3',
    '−-50',
    '−\n750',
    '1\t234',
    'EUR\n500',
    '1  200',
    '€ 4 200,50 EUR',
    '€ −+ 42',
    '− € − 45',
    '€ 1 2',
    '1%%',
    '1 00',
    '100 € 13',
    '€1€',
    '-1-2',
    '1+2',
    '4200.759',
    '4200,759',
    '9007199254740992',
    '0,001',
    '0.001',
    'NaN',
    '42%',
    '(500)',
    '1.00.00',
  ])('refuses %s instead of joining digits', (raw) => {
    expect(parseGroupedNumber(raw, separators, 2)).toBeNaN()
  })
  test('a lone separator before three digits is a thousands separator only in the active locale', () => {
    expect(parseGroupedNumber('1' + separators.group + '250', separators, 2)).toBe(1250)
    expect(parseGroupedNumber('1' + separators.decimal + '250', separators, 2)).toBeNaN()
  })
  test('whole numbers accept zero cents and retain fractional text until corrected', () => {
    for (const raw of ['€1,234.00', '1.234,00 €', '1234', '1234,0'])
      expect(parseGroupedNumber(raw, separators, 0)).toBe(1234)
    for (const raw of ['1234.50', '1.234,01', '12.3', '12,3', '12e3']) {
      expect(parseGroupedNumber(raw, separators, 0)).toBeNaN()
      expect(
        editGroupedNumber(
          { previous: '', raw, caret: raw.length, inserted: raw },
          locale,
          separators,
          0
        ).display
      ).toBe(raw)
    }
  })
  const edit = (
    previous: string,
    raw: string,
    caret: number,
    inserted: string | null,
    places: 0 | 2 = 2
  ) => editGroupedNumber({ previous, raw, caret, inserted }, locale, separators, places)
  test('typing digits through automatic grouping keeps the amount and caret', () => {
    const g = separators.group
    expect(edit('999', '9999', 4, '9')).toEqual({ display: '9' + g + '999', caret: 5 })
    expect(edit('9' + g + '999', '9' + g + '9994', 6, '4')).toEqual({
      display: '99' + g + '994',
      caret: 6,
    })
    expect(edit('9' + g + '999', '9' + g + '99', 4, null)).toEqual({ display: '999', caret: 3 })
    expect(edit('9' + g + '999', '91' + g + '999', 2, '1')).toEqual({
      display: '91' + g + '999',
      caret: 2,
    })
    expect(edit('9' + g + '999', '9999', 1, null)).toEqual({ display: '9' + g + '999', caret: 1 })
    expect(edit('9' + g + '999', '9' + g + '99', 4, '9' + g + '99')).toEqual({
      display: '9' + separators.decimal + '99',
      caret: 4,
    })
  })
  test('a decimal key after a grouped amount is distinct from the existing grouping', () => {
    const d = separators.decimal
    const base = '4' + separators.group + '200'
    for (const mark of [',', '.']) {
      expect(edit(base, base + mark, 6, mark)).toEqual({ display: base + d, caret: 6 })
      expect(edit(base + d, base + d + '7', 7, '7')).toEqual({ display: base + d + '7', caret: 7 })
      expect(edit(base + d + '7', base + d + '75', 8, '5')).toEqual({
        display: base + d + '75',
        caret: 8,
      })
    }
  })
  test('a whole pasted number, including a foreign currency format, is parsed as a single entry', () => {
    const expected = '4' + separators.group + '200' + separators.decimal + '75'
    for (const raw of ['4200.75', '4200,75', '4.200,75 €', '€4,200.75']) {
      expect(edit('4' + separators.group + '200', raw, raw.length, raw)).toEqual({
        display: expected,
        caret: expected.length,
      })
    }
  })
})

describe('unsubmitted amount in another language', () => {
  test.each([
    ['de', '4.950,50', 'en', '4,950.50', 4950.5],
    ['en', '4,950.50', 'de', '4.950,50', 4950.5],
    ['en', '1,250', 'de', '1.250', 1250],
    ['de', '1.250', 'en', '1,250', 1250],
    ['en', '-41.01', 'de', '-41,01', -41.01],
    ['de', '4,', 'en', '4.', 4],
  ] as const)(
    'reads %s %s once before displaying it in %s',
    (source, display, locale, text, numeric) => {
      expect(localAmountDraft({ locale: source, display }, locale)).toEqual({
        display: text,
        numeric,
      })
    }
  )
  test.each([
    ['de', '4,200', 'en'],
    ['en', '4.200', 'de'],
    ['de', '4.002,300', 'en'],
    ['de', '', 'en'],
    ['en', '-', 'de'],
    ['en', '1.2.3', 'de'],
  ])('never turns an invalid %s entry %s into a valid amount in %s', (source, display, locale) => {
    const translated = localAmountDraft({ locale: source, display }, locale)
    expect(translated.display).toBe(display)
    expect(translated.numeric).toBeNaN()
  })
})
