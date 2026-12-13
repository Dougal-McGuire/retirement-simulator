import { DEFAULT_PARAMS, WITHDRAWAL_STRATEGIES as rules, type WithdrawalStrategy } from '@/types'
import { runMonteCarloSimulation } from '../engine'
import { summarizeComparison, type ComparisonResult } from '../strategyComparison'
import { nextStrategyOrder, orderedStrategies, type StrategyOrder } from '../strategyOrder'

const [fixed, dynamic, guardrails, percentage, lifecycle] = rules
const target = 3500
const sample = summarizeComparison(
  runMonteCarloSimulation({
    ...DEFAULT_PARAMS,
    simulationRuns: 20,
    lifestyleFloorMonthlyReal: target,
  })
)

function results() {
  const values = {} as Record<WithdrawalStrategy, ComparisonResult>
  for (const [index, rule] of rules.entries()) {
    const summary = {
      ...sample.summary,
      successRate: [94, 91, 100, 100, 96][index],
      typicalMedianMonthly: 4000 + 100 * index,
      medianLifetimeSpending: 200000 - index * 1000,
    }
    const at70 = {
      ...summary,
      typicalMedianMonthly: 4400 - 100 * index,
      guaranteedFloor: [1000, 0, 1800, 0, 900][index],
      volatilityRatio: [4, 2, null, 5, 3][index],
    }
    const budget = {
      ...sample.budget!,
      target,
      rate: [83, 87, 72, 81, 40][index],
      medianMonthlyGapReal: [15, 30, null, 25, 5][index],
      medianFirstAge: [75, 79, null, 74, 70][index],
      medianAffectedYears: [6, 5, null, 2, 4][index],
    }
    values[rule] = { summary, years: new Map([[70, at70]]), nominal: new Map(), budget }
  }
  return values
}

test('repeated taps reverse the order then restore the original, with smaller gaps first', () => {
  const high = nextStrategyOrder(null, 'held')
  expect(high).toEqual({ by: 'held', direction: 'descending' })
  const low = nextStrategyOrder(high, 'held')
  expect(low).toEqual({ by: 'held', direction: 'ascending' })
  expect(nextStrategyOrder(low, 'held')).toBeNull()
  for (const column of ['gap', 'duration', 'volatility'] as const) {
    expect(nextStrategyOrder(high, column)).toEqual({ by: column, direction: 'ascending' })
  }
})

test('the measured metric determines order, equal rates keep their original order and no data is mutated', () => {
  const original = rules.slice()
  const data = results()
  expect(orderedStrategies(data, null, null, target)).toEqual(original)
  expect(orderedStrategies(data, nextStrategyOrder(null, 'success'), null, target)).toEqual([
    guardrails,
    percentage,
    lifecycle,
    fixed,
    dynamic,
  ])
  expect(orderedStrategies(data, { by: 'success', direction: 'ascending' }, null, target)).toEqual([
    dynamic,
    fixed,
    lifecycle,
    guardrails,
    percentage,
  ])
  expect(orderedStrategies(data, nextStrategyOrder(null, 'held'), null, target)).toEqual([
    dynamic,
    fixed,
    percentage,
    guardrails,
    lifecycle,
  ])
  expect(rules).toEqual(original)
  expect(data).toEqual(results())
})

test('age columns use the chosen year. Unavailable floors, spreads and gaps always come last', () => {
  const data = results()
  const order = (by: StrategyOrder['by'], age: number | null = 70) =>
    orderedStrategies(data, nextStrategyOrder(null, by), age, target)
  expect(order('monthly', null)).toEqual([...rules].reverse())
  expect(order('monthly')).toEqual(rules)
  expect(order('lifetimeSpending')).toEqual(rules)
  expect(order('floor')).toEqual([guardrails, fixed, lifecycle, dynamic, percentage])
  expect(order('volatility')).toEqual([dynamic, lifecycle, fixed, percentage, guardrails])
  expect(order('gap')).toEqual([lifecycle, fixed, percentage, dynamic, guardrails])
  expect(order('firstGap')).toEqual([dynamic, fixed, percentage, lifecycle, guardrails])
  expect(order('duration')).toEqual([percentage, lifecycle, dynamic, fixed, guardrails])
  expect(orderedStrategies(data, { by: 'gap', direction: 'descending' }, null, target)).toEqual([
    dynamic,
    percentage,
    fixed,
    lifecycle,
    guardrails,
  ])
})

test('pending results and counts from another budget cannot produce a partial ranking', () => {
  const data = results()
  expect(
    orderedStrategies(
      { [guardrails]: data[guardrails] },
      nextStrategyOrder(null, 'success'),
      null,
      target
    )
  ).toEqual(rules)
  data[dynamic].budget = { ...data[dynamic].budget!, target: target - 1 }
  expect(orderedStrategies(data, nextStrategyOrder(null, 'held'), null, target)).toEqual(rules)
  expect(orderedStrategies(data, nextStrategyOrder(null, 'gap'), null, target)).toEqual(rules)
  expect(orderedStrategies(data, nextStrategyOrder(null, 'monthly'), null, target)).toEqual(
    [...rules].reverse()
  )
})
