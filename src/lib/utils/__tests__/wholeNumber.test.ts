import { parseWholeNumber, stepWholeNumber } from '../wholeNumber'

const bounds = { min: 16, max: 100 }
describe('whole number entry', () => {
  it.each([
    ['55', 55],
    [' 067 ', 67],
    ['90', 90],
    ['0', 0],
  ] as const)('reads digits in %j', (text, value) => {
    expect(parseWholeNumber(text)).toBe(value)
  })
  it.each([
    '',
    '-',
    '5.4',
    '5,4',
    '5e1',
    '0x2F',
    '4 7',
    '54 Jahre',
    '6,',
    '0.5',
    '+67',
    '12.0',
    '12345678901234567890123456',
  ])('never converts %j into an age', (text) => {
    expect(parseWholeNumber(text)).toBeNaN()
  })
  it('steps one year at a time and stays inside the bounds', () => {
    expect(stepWholeNumber('ArrowUp', 55, bounds)).toBe(56)
    expect(stepWholeNumber('ArrowDown', 55, bounds)).toBe(54)
    expect(stepWholeNumber('ArrowUp', 100, bounds)).toBe(100)
    expect(stepWholeNumber('ArrowDown', 16, bounds)).toBe(16)
  })
  it('leaves navigation and editing keys to the browser', () => {
    expect(stepWholeNumber('ArrowLeft', 55, bounds)).toBeUndefined()
    expect(stepWholeNumber('ArrowRight', 55, bounds)).toBeUndefined()
    expect(stepWholeNumber('Enter', 55, bounds)).toBeUndefined()
    expect(stepWholeNumber('Escape', 55, bounds)).toBeUndefined()
  })
})
