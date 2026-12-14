import { buildFanGeometry, FAN_H } from '../fanGeometry'
import { createMoney } from '@/lib/format/money'

const money = createMoney('en-US', {
  unit: '€{value}',
  million: '€{value}M',
  thousand: '€{value}k',
  points: '{value} pts',
})

describe('signed fan for differences between plans', () => {
  test.each([
    [[-18000, -2000, -745]],
    [[-125, 171800, 63121]],
    [[0, 4900000, 400000]],
    [[53, -27, 38]],
    [[-1, 0, 1]],
    [[-1, -3, -4]],
  ])('uses the whole window plus zero for %j', (values) => {
    const g = buildFanGeometry([45, 46, 47], [values], { difference: true })
    const axis = g.gridLines.map((tick) => tick.value)
    expect(axis).toContain(0)
    expect(axis.length).toBeLessThanOrEqual(7)
    for (const v of [...values, 0]) {
      expect(g.y(v)).toBeGreaterThan(0)
      expect(g.y(v)).toBeLessThan(FAN_H)
    }
    for (const v of values) expect(Math.sign(g.y(0) - g.y(v))).toBe(Math.sign(v))
    const labels = axis.map(money.axis)
    expect(new Set(labels).size).toBe(axis.length)
  })

  test.each([[[]], [[0]], [[0, 0]]])('shows a single, centered reference for %j', (values) => {
    const g = buildFanGeometry([60, 61], [values], { difference: true })
    expect(g.y(0)).toEqual(FAN_H / 2)
    expect(g.gridLines).toHaveLength(1)
    expect(g.gridLines[0].value).toBe(0)
  })

  test('large negative ticks match the units and precision of positive ticks', () => {
    expect(money.axis(-2500000)).toBe('−€2.5M')
    expect(money.axis(-3200)).toBe('−€3.2k')
    expect(money.axis(-500)).toBe('−€500')
  })
})
