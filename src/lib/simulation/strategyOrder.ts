import { WITHDRAWAL_STRATEGIES, type WithdrawalStrategy } from '@/types'
import { spendingAt, type ComparisonResult } from './strategyComparison'

export type StrategyMetric =
  | 'success'
  | 'monthly'
  | 'lifetimeSpending'
  | 'floor'
  | 'volatility'
  | 'held'
  | 'gap'
  | 'firstGap'
  | 'duration'

export type StrategyOrder = { by: StrategyMetric; direction: 'ascending' | 'descending' }

export function strategyOrders(by: StrategyMetric): [StrategyOrder, StrategyOrder] {
  const lowerFirst = by === 'gap' || by === 'duration' || by === 'volatility'
  return [
    { by, direction: lowerFirst ? 'ascending' : 'descending' },
    { by, direction: lowerFirst ? 'descending' : 'ascending' },
  ]
}

export function nextStrategyOrder(
  order: StrategyOrder | null,
  by: StrategyMetric
): StrategyOrder | null {
  const [first, second] = strategyOrders(by)
  if (order?.by !== by) return first
  return order.direction === first.direction ? second : null
}

/** Use the same year, budget and missing values as the displayed cells.
 * A dash for “no gap” or “no floor” does not represent a measured zero. */
function metric(
  result: ComparisonResult,
  by: StrategyMetric,
  age: number | null,
  target: number | null
) {
  const row = spendingAt(result, age)
  switch (by) {
    case 'success':
      return row.successRate
    case 'monthly':
      return row.typicalMedianMonthly
    case 'lifetimeSpending':
      return row.medianLifetimeSpending
    case 'floor':
      return row.guaranteedFloor && row.guaranteedFloor > 0 ? row.guaranteedFloor : null
    case 'volatility':
      return row.volatilityRatio
  }
  const budget = result.budget
  if (!budget || budget.target !== target) return undefined
  switch (by) {
    case 'held':
      return budget.rate
    case 'gap':
      return budget.medianMonthlyGapReal
    case 'firstGap':
      return budget.medianFirstAge
    case 'duration':
      return budget.medianAffectedYears
  }
}

/** Sort only a complete measurement. Pending paths remain in their normal
 * positions. Stable sorting preserves that order for ties in either direction. */
export function orderedStrategies(
  outcomes: Partial<Record<WithdrawalStrategy, ComparisonResult>>,
  order: StrategyOrder | null,
  age: number | null,
  target: number | null
): readonly WithdrawalStrategy[] {
  if (!order) return WITHDRAWAL_STRATEGIES
  const values = new Map<WithdrawalStrategy, number | null>()
  for (const rule of WITHDRAWAL_STRATEGIES) {
    const result = outcomes[rule]
    if (!result) return WITHDRAWAL_STRATEGIES
    const n = metric(result, order.by, age, target)
    if (n === undefined) return WITHDRAWAL_STRATEGIES
    values.set(rule, n)
  }
  return [...WITHDRAWAL_STRATEGIES].sort((a, b) => {
    const x = values.get(a) ?? null
    const y = values.get(b) ?? null
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return order.direction === 'ascending' ? x - y : y - x
  })
}
