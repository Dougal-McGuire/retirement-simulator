import type { SpendingCorridorPoint } from '@/lib/simulation/spendingCorridor'
import { corridorPlot, corridorRate } from '../corridorPlot'

function point(age: number, patch: Partial<SpendingCorridorPoint> = {}): SpendingCorridorPoint {
  return {
    age,
    spending_p10: 900,
    spending_p50: 1100,
    spending_p90: 1700,
    spending_band_lower: 900,
    spending_band_height: 800,
    fundedByIncome: 300,
    fundedByPortfolio: 900,
    sale: null,
    floor: 1000,
    ceiling: 2200,
    ruleWithdrawalRate: 0.04,
    withdrawalRateMean: 0.057,
    ...patch,
  }
}

test('the median scale clips only the ceiling and the full scale includes it', () => {
  const points = [point(60), point(61, { ceiling: 90000, fundedByIncome: 3500 }), point(62)]
  const focus = corridorPlot(points, 'ruleWithdrawalRate', 'focus')
  expect(focus.clipped).toBe(true)
  expect(focus.moneyMax).toBeGreaterThanOrEqual(3500)
  expect(focus.moneyMax).toBeLessThan(90000)
  const full = corridorPlot(points, 'ruleWithdrawalRate', 'full')
  expect(full.clipped).toBe(false)
  expect(full.moneyMax).toBeGreaterThanOrEqual(90000)
  expect(full.rateMax).toEqual(focus.rateMax)
  expect(full.median).not.toEqual(focus.median)
})

test('one series determines both the values and the percent scale, even inside a zoom', () => {
  const points = [
    point(60, { ruleWithdrawalRate: 0.02, withdrawalRateMean: 0.39 }),
    point(61, { ruleWithdrawalRate: 0.02, withdrawalRateMean: 0.31 }),
    point(62, { ruleWithdrawalRate: null }),
  ]
  expect(corridorRate(points.slice(0, 2))).toBe('ruleWithdrawalRate')
  const rate = corridorRate(points)
  expect(rate).toBe('withdrawalRateMean')
  const plot = corridorPlot(points.slice(0, 2), rate, 'focus')
  expect(plot.rateMax).toBeGreaterThanOrEqual(0.39)
  expect(corridorPlot(points.slice(0, 2), 'ruleWithdrawalRate', 'focus').rateMax).toBeLessThan(0.05)
})

test('a missing rate interrupts the line, a measured zero stays on the baseline', () => {
  const points = [
    point(60),
    point(61, { withdrawalRateMean: 0 }),
    point(62, { withdrawalRateMean: null }),
    point(63),
    point(64),
  ]
  const plot = corridorPlot(points, 'withdrawalRateMean', 'full')
  expect(plot.rate.match(/M/g)).toHaveLength(2)
  expect(plot.rate).toContain('25,100')
  expect(plot.rate).not.toContain('50,')
  expect(plot.median.match(/M/g)).toHaveLength(1)
  expect(plot.band).toMatch(/Z$/)
})

test('one year and an empty portfolio still have a finite scale without a phantom rate', () => {
  const data = [
    point(90, {
      spending_p10: 0,
      spending_p50: 0,
      spending_p90: 0,
      spending_band_lower: 0,
      spending_band_height: 0,
      fundedByIncome: null,
      fundedByPortfolio: null,
      floor: null,
      ceiling: null,
      ruleWithdrawalRate: null,
      withdrawalRateMean: null,
    }),
  ]
  const plot = corridorPlot(data, corridorRate(data), 'focus')
  expect(plot.moneyMax).toBeGreaterThan(0)
  expect(plot.rateMax).toBeNull()
  expect(plot.rate).toBe('')
  expect(plot.income).toBe('')
  expect(plot.floor).toBe('')
  expect(plot.ceiling).toBe('')
  expect(plot.median).toBe('M50,100')
  expect(plot.band).not.toMatch(/NaN|Infinity/)
})

test('paid spending, the mean from income and the promised floor can each set the scale', () => {
  for (const patch of [{ spending_p90: 3100 }, { floor: 3700 }, { fundedByIncome: 3000 }]) {
    const plot = corridorPlot([point(60, patch), point(61)], 'ruleWithdrawalRate', 'focus')
    expect(plot.moneyMax).toBeGreaterThanOrEqual(Object.values(patch)[0])
    expect(plot.clipped).toBe(false)
  }
})
