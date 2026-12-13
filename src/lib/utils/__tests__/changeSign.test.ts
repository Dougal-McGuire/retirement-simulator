import { changeSign } from '../changeSign'

describe('changing the sign of a decimal entry', () => {
  test.each([
    ['2,375', 2, 4, '-2,375', 3, 5],
    ['−2.375 %', 1, 2, '2.375 %', 0, 1],
    ['+3.00', 1, 4, '-3.00', 1, 4],
    ['-0,5', 0, 4, '0,5', 0, 3],
    ['1,', 2, 2, '-1,', 3, 3],
    ['12.3,4', 4, 4, '-12.3,4', 5, 5],
    ['-', 1, 1, '', 0, 0],
    ['', 0, 0, '-', 1, 1],
    ['0', 1, 1, '-0', 1, 2],
    ['-0', 2, 2, '0', 0, 1],
    ['-1.25', 0, 0, '1.25', 0, 0],
    ['  −2.75  ', 7, 7, '2.75', 4, 4],
    ['1.20 %', 0, 6, '-1.20 %', 1, 7],
  ] as const)(
    'keeps the digits of "%s" available for the next key',
    (raw, start, end, display, left, right) => {
      expect(changeSign(raw, start, end)).toEqual({ display, start: left, end: right })
    }
  )
})
