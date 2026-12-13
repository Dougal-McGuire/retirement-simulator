import { DEFAULT_PARAMS, type SimulationResults } from '@/types'
import { measureFlowImpact } from '../useFlowMeasurements'
import { impactInEuros, impactSeries, impactBar } from '../impact'
import {
  isLeverSaturated,
  LEVER_SATURATION,
  LEVER_SETTLE_MS,
  measureLever,
  shouldMeasureLevers,
  sortLeverResults,
  terminalP10,
  type LeverGateInputs,
  type LeverResult,
} from '../useLeverMeasurements'

const open: LeverGateInputs = {
  near: true,
  comparing: false,
  busy: false,
  current: true,
  holding: false,
}

const results = (successRate: number, p10End: number): SimulationResults => ({
  ages: [60, 61, 62],
  assetPercentiles: {
    p10: [100, 50, p10End],
    p20: [0, 0, 0],
    p50: [0, 0, 0],
    p80: [0, 0, 0],
    p90: [0, 0, 0],
  },
  spendingPercentiles: {
    p10: [0, 0, 0],
    p20: [0, 0, 0],
    p50: [0, 0, 0],
    p80: [0, 0, 0],
    p90: [0, 0, 0],
  },
  successRate,
  params: DEFAULT_PARAMS,
})

describe('lever measurement gating', () => {
  // The control column is always on screen, so "no panel open" is no longer
  // part of the gate: idleness is.
  it('measures when the list is near, nothing is running or held, and results are current', () => {
    expect(shouldMeasureLevers(open)).toBe(true)
  })

  it.each([
    ['the list is off screen', { near: false }],
    ['compare mode hides the sections', { comparing: true }],
    ['a run is loading or queued', { busy: true }],
    ['the results describe another draft', { current: false }],
    ['a control of the column is held', { holding: true }],
  ] as const)('waits while %s', (_reason, override) => {
    expect(shouldMeasureLevers({ ...open, ...override })).toBe(false)
  })

  it('settles for 800 ms (spec §5.5, §7)', () => {
    expect(LEVER_SETTLE_MS).toBe(800)
  })
})

describe('lever results', () => {
  it('saturates at 99 %', () => {
    expect(LEVER_SATURATION).toBe(99)
    expect(isLeverSaturated(98.9)).toBe(false)
    expect(isLeverSaturated(99)).toBe(true)
    expect(isLeverSaturated(100)).toBe(true)
  })

  it('reads the worst decile at the horizon', () => {
    expect(terminalP10(results(90, 1234))).toBe(1234)
  })

  it('measures a lever against the base result', () => {
    const base = results(90.2, 100_000)
    expect(measureLever('moreSavings', base, results(93.5, 160_000))).toEqual({
      id: 'moreSavings',
      successRate: 93.5,
      delta: 93.5 - 90.2,
      worstDecileEnd: 160_000,
      worstDecileDelta: 60_000,
    })
  })

  const levers: LeverResult[] = [
    { id: 'laterRetirement', successRate: 95, delta: 3, worstDecileEnd: 0, worstDecileDelta: 900 },
    { id: 'moreSavings', successRate: 93, delta: 1, worstDecileEnd: 0, worstDecileDelta: 5000 },
    { id: 'lowerSpending', successRate: 97, delta: 5, worstDecileEnd: 0, worstDecileDelta: 100 },
  ]

  it('sorts by success-rate delta, biggest first', () => {
    expect(sortLeverResults(levers, false).map((lever) => lever.id)).toEqual([
      'lowerSpending',
      'laterRetirement',
      'moreSavings',
    ])
  })

  it('sorts by worst-decile delta once saturated', () => {
    expect(sortLeverResults(levers, true).map((lever) => lever.id)).toEqual([
      'moreSavings',
      'laterRetirement',
      'lowerSpending',
    ])
  })

  it('does not reorder its input', () => {
    const copy = [...levers]
    sortLeverResults(levers, false)
    expect(levers).toEqual(copy)
  })
})

describe('the euro unit in impact comparisons', () => {
  const withReal = (nominal: number, today: number) => {
    const run = results(100, nominal)
    run.assetPercentilesReal = { ...run.assetPercentiles, p10: [95, 40, today] }
    return run
  }
  const base = withReal(1_000_000, 550_000)
  const next = withReal(1_350_000, 615_600)

  it('uses the measured real percentile for both ends of a change, leaving nominal intact', () => {
    const lever = measureLever('laterRetirement', base, next)
    const flow = measureFlowImpact('medical', true, base, next)
    for (const change of [lever, flow]) {
      expect(impactInEuros(change, true)).toMatchObject({
        worstDecileEnd: 615_600,
        worstDecileDelta: 65_600,
      })
      expect(impactInEuros(change, false)).toMatchObject({
        worstDecileEnd: 1_350_000,
        worstDecileDelta: 350_000,
      })
      expect(change.worstDecileEnd).toBe(1_350_000)
    }
  })

  it('keeps a true zero and ranks changes by their effect in the displayed unit', () => {
    const first = measureLever('laterRetirement', base, next)
    const second = measureLever('lowerSpending', base, withReal(1_400_000, 0))
    const displayed = [first, second].map((change) => impactInEuros(change, true))
    expect(displayed[1]).toMatchObject({ worstDecileEnd: 0, worstDecileDelta: -550_000 })
    expect(sortLeverResults(displayed, true).map((change) => change.id)).toEqual([
      'laterRetirement',
      'lowerSpending',
    ])
  })

  it('keeps legacy results together in nominal euros when either side lacks real values', () => {
    const legacy = results(100, 1_000_000)
    const old = measureLever('moreSavings', legacy, next)
    const missing = measureFlowImpact('trip', false, next, legacy)
    expect(old.real).toBeUndefined()
    expect(missing.real).toBeUndefined()
    expect(impactInEuros(old, true).worstDecileDelta).toBe(350_000)
    expect(impactInEuros(missing, true).worstDecileDelta).toBe(-350_000)
  })
})

describe('the shared change scale', () => {
  const lever = (rate: number) => measureLever('moreSavings', results(88, 0), results(rate, 0))

  it('aligns increases and decreases on opposite sides of one zero', () => {
    const { bounds } = impactSeries([lever(87), lever(92), lever(89)], false, false)
    expect(impactBar(-1, bounds)).toEqual({ zero: 20, left: 0, width: 20 })
    expect(impactBar(4, bounds)).toEqual({ zero: 20, left: 20, width: 80 })
    expect(impactBar(1, bounds)).toEqual({ zero: 20, left: 20, width: 20 })
  })

  it('hides the scale for no visible effect', () => {
    const { bounds } = impactSeries([lever(88.01), lever(88)], false, false)
    expect(impactBar(0, bounds)).toBeNull()
  })
})
