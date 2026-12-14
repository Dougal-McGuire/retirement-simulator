import { ageTargets, type AgeTargetSettings } from '../ageTargets'

const plan = { currentAge: 55, endAge: 90, monthlyBudget: 5242 }
const defaults: AgeTargetSettings = {
  budgetOverride: null,
  probability: '90',
  endOverride: null,
  maxOverride: null,
}

const trial = (settings: Partial<AgeTargetSettings> = {}, locale = 'en') =>
  ageTargets({ ...defaults, ...settings }, plan, locale)

describe('retirement age trial settings', () => {
  it('retains a transferred budget across languages, distinct from an explicit cent entry', () => {
    const amount = 62900 / 12
    for (const [locale, text] of [
      ['de', '5241,67'],
      ['en', '5241.67'],
    ]) {
      const carried = trial({ budgetOverride: { amount } }, locale)
      expect(carried.budget).toMatchObject({
        raw: text,
        value: amount,
        displayed: 5241.67,
        yearly: 62900,
        rounded: true,
      })
      expect(carried.valid).toBe(true)
      expect(trial({ budgetOverride: { text, locale } }, locale).budget).toMatchObject({
        value: 5241.67,
        yearly: 62900.04,
        rounded: false,
      })
      expect(trial({ budgetOverride: { amount: 4200.75 } }, locale).budget).toMatchObject({
        yearly: 50409,
        rounded: false,
      })
    }
  })

  it('starts with the plan and follows the horizon until the user picks a limit', () => {
    const fields = trial()
    expect(fields.valid).toBe(true)
    expect(fields.budget.value).toBe(5242)
    expect(fields.probability.value).toBe(90)
    expect(fields.end.value).toBe(90)
    expect(fields.maxAge.value).toBe(90)
    expect(trial({ endOverride: '95' }).maxAge.value).toBe(95)
    expect(trial({ endOverride: '105' }).maxAge.value).toBe(100)
    expect(trial({ endOverride: '95', maxOverride: '84' }).maxAge.value).toBe(84)
  })

  it('uses the plan horizon for a blank or malformed end age, never a partial number', () => {
    for (const endOverride of ['', '9', '9,5', '95.0', '9e1', '121', '54']) {
      const fields = trial({ endOverride })
      expect(fields.valid).toBe(false)
      expect(fields.end.valid).toBe(false)
      expect(fields.end.raw).toBe(endOverride)
      expect(fields.maxAge.raw).toBe('90')
    }
  })

  it('keeps an explicit latest age until corrected instead of lowering it silently', () => {
    const fields = trial({ endOverride: '66', maxOverride: '70' })
    expect(fields.valid).toBe(false)
    expect(fields.end.valid).toBe(true)
    expect(fields.maxAge).toMatchObject({ raw: '70', valid: false, min: 55, max: 66 })
    expect(trial({ endOverride: '55', maxOverride: '55' }).valid).toBe(true)
  })

  it.each(['0', '101', '90,5', '9e1', '', '9,0 % %', '90.000000000000001'])(
    'rejects %j as a whole target percentage',
    (probability) => {
      expect(trial({ probability }).probability.valid).toBe(false)
    }
  )
  it.each(['90', '90 %', '90%', '90,00 %'])('accepts %j as 90 percent', (probability) => {
    expect(trial({ probability }).probability).toMatchObject({ value: 90, valid: true })
  })

  it.each([
    ['en', '4,200.75'],
    ['en', '4.200,75 €'],
    ['de', '€4,200.75'],
    ['de', '4200,75'],
  ])('allows cents and both unambiguous notations in %s with %j', (locale, text) => {
    const fields = trial({ budgetOverride: { text, locale } }, locale)
    expect(fields.budget).toMatchObject({ value: 4200.75, valid: true, raw: text })
  })
  it('uses the original language for ambiguous grouping, including after switching languages', () => {
    const ok = trial({ budgetOverride: { text: '4.200', locale: 'de' } }, 'en')
    expect(ok.budget).toMatchObject({ value: 4200, valid: true, raw: '4200' })
    const rejected = trial({ budgetOverride: { text: '4,200', locale: 'de' } }, 'en')
    expect(rejected.valid).toBe(false)
    expect(rejected.budget).toMatchObject({ valid: false, raw: '4,200' })
  })
  it('reformats accepted cents when switching languages', () => {
    const fields = trial({ budgetOverride: { text: '4,200.75', locale: 'en' } }, 'de')
    expect(fields.budget).toMatchObject({ value: 4200.75, valid: true, raw: '4200,75' })
  })

  it.each(['12e3', '1 2', '−750', '4,200.755', ''])('keeps %j out of the comparison', (text) => {
    const fields = trial({ budgetOverride: { text, locale: 'en' } })
    expect(fields.valid).toBe(false)
    expect(fields.budget).toMatchObject({ valid: false, raw: text })
  })
})
