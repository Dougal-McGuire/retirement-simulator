import { longevityBeyond, survivalShare } from '../lifeTable'

describe('life table 2023/2025', () => {
  it('only ever loses people with age', () => {
    for (const sex of ['women', 'men'] as const)
      for (let age = 16; age < 100; age++)
        expect(survivalShare(sex, age, age + 1)).toBeGreaterThan(0.5)
    for (const sex of ['women', 'men'] as const)
      for (let age = 16; age < 100; age++) expect(survivalShare(sex, age, age + 1)).toBeLessThan(1)
  })

  it('reproduces the published one-year survival probabilities', () => {
    // Destatis p(x), tables 12613-b01 and 12613-b02.
    expect(survivalShare('men', 55, 56)).toBeCloseTo(0.994842, 4)
    expect(survivalShare('men', 91, 92)).toBeCloseTo(0.79824, 4)
    expect(survivalShare('women', 55, 56)).toBeCloseTo(0.997174, 4)
    expect(survivalShare('women', 91, 92)).toBeCloseTo(0.838947, 4)
  })

  it('adds up to the published remaining life expectancy at 55', () => {
    // e(55) = 26.11 (men) and 29.92 (women). Half a year for the year of
    // death; the table ends at 100, so the sum falls a touch short.
    const years = (sex: 'women' | 'men') => {
      let sum = 0.5
      for (let to = 56; to <= 100; to++) sum += survivalShare(sex, 55, to)
      return sum
    }
    expect(years('men')).toBeCloseTo(26.1, 0)
    expect(years('women')).toBeCloseTo(29.9, 0)
  })
})

describe('longevityBeyond', () => {
  it('asks for the birthday after the last paid year', () => {
    expect(longevityBeyond(55, 90)).toEqual({ birthday: 91, women: 30, men: 17, either: 42 })
  })

  it('rises with the age already reached', () => {
    const young = longevityBeyond(40, 90)!
    const old = longevityBeyond(80, 90)!
    expect(old.women).toBeGreaterThan(young.women)
    expect(old.men).toBeGreaterThan(young.men)
  })

  it('stops at the end of the table', () => {
    expect(longevityBeyond(55, 110)).toEqual(longevityBeyond(55, 99))
    expect(longevityBeyond(55, 110)?.birthday).toBe(100)
  })

  it('has nothing to say when the birthday is behind', () => {
    expect(longevityBeyond(100, 105)).toBeNull()
    expect(longevityBeyond(70, 65)).toBeNull()
    expect(longevityBeyond(Number.NaN, 90)).toBeNull()
  })
})
