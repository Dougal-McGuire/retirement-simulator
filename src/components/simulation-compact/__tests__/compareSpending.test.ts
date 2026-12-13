import { DEFAULT_PARAMS } from '@/types'
import { runMonteCarloSimulation } from '@/lib/simulation/engine'
import { spendingAtAge, comparisonSpending, commonRetirement } from '../comparisonSpending'

const run = (currentAge: number, retirementAge: number, endAge: number) =>
  runMonteCarloSimulation({
    ...DEFAULT_PARAMS,
    currentAge,
    retirementAge,
    endAge,
    simulationRuns: 100,
  })

test('the same age uses each plan’s own monthly spending percentiles and cumulative funded paths', () => {
  const results = run(55, 60, 90)
  const other = run(58, 62, 80)
  for (const item of [results, other]) {
    const age = 75
    const index = item.ages.indexOf(age)
    const series = comparisonSpending(item, false)
    const row = spendingAtAge(series, age)
    expect(row).toMatchObject({
      kind: 'retired',
      p10: item.spendingPercentiles.p10[index],
      p50: item.spendingPercentiles.p50[index],
      covered: 100 - Math.round(item.depletionByAge![index] * 100),
      paths: 100,
    })
  }
})

test('the purchasing power switch affects monthly amounts while coverage always counts the same paths', () => {
  const results = run(55, 60, 90)
  const real = spendingAtAge(comparisonSpending(results, true), 80)
  const nominal = spendingAtAge(comparisonSpending(results, false), 80)
  expect(real.kind).toBe('retired')
  if (real.kind !== 'retired' || nominal.kind !== 'retired')
    throw new Error('Age must be in retirement')
  expect(real.p50).toBe(results.spendingPercentilesReal!.p50[25])
  expect(real.p50).not.toBe(nominal.p50)
  expect([real.covered, real.paths]).toEqual([nominal.covered, nominal.paths])
})

test('before retirement and after the horizon are both distinct from paid spending of zero', () => {
  const results = run(58, 65, 80)
  const series = comparisonSpending(results, false)
  expect(spendingAtAge(series, 57)).toEqual({ kind: 'outside' })
  expect(spendingAtAge(series, 64)).toEqual({ kind: 'before', age: 65 })
  expect(spendingAtAge(series, 65)).toMatchObject({ kind: 'retired' })
  expect(spendingAtAge(series, 81)).toEqual({ kind: 'outside' })
  const zero = comparisonSpending(
    {
      ...results,
      spendingPercentiles: { ...results.spendingPercentiles, p10: results.ages.map(() => 0) },
    },
    false
  )
  expect(spendingAtAge(zero, 79)).toMatchObject({ kind: 'retired', p10: 0 })
})

test('a missing curve cannot turn into 100% coverage or pass nominal amounts off as purchasing power', () => {
  const results = run(55, 60, 90)
  const legacy = { ...results, spendingPercentilesReal: undefined, depletionByAge: undefined }
  expect(spendingAtAge(comparisonSpending(legacy, true), 75)).toMatchObject({
    kind: 'retired',
    p10: null,
    p50: null,
    covered: null,
    paths: null,
  })
})

test('the shared retirement range respects all three horizons and the visible chart range', () => {
  const one = comparisonSpending(run(55, 60, 90), false)
  const two = comparisonSpending(run(58, 65, 80), false)
  const three = comparisonSpending(run(60, 63, 76), false)
  expect(commonRetirement([one, two, three], 55, 90)).toEqual({ from: 65, to: 76 })
  expect(commonRetirement([one, two, three], 66, 72)).toEqual({ from: 66, to: 72 })
  expect(commonRetirement([one, two], 55, 63)).toBeNull()
  expect(commonRetirement([one, comparisonSpending(run(57, 65, 75), false)], 60, 65)).toEqual({
    from: 65,
    to: 65,
  })
})
