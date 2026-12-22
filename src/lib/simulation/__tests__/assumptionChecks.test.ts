import { DEFAULT_PARAMS, type SimulationParams } from '@/types'
import { formatSimulationRateRange } from '@/lib/format/simulationRate'
import { buildAssumptionChecks, RETURN_CHECKS } from '../assumptionChecks'
import { runMonteCarloSimulation } from '../engine'

const checkOf = (params: SimulationParams, id: string) =>
  buildAssumptionChecks(params).find((check) => check.id === id)?.params

describe('buildAssumptionChecks', () => {
  it('changes one assumption at a time and keeps the paths comparable', () => {
    const params = { ...DEFAULT_PARAMS, averageROI: 0.07, averageInflation: 0.021 }
    for (const { id, params: next } of buildAssumptionChecks(params)) {
      const changed = (Object.keys(params) as (keyof SimulationParams)[]).filter(
        (key) => JSON.stringify(params[key]) !== JSON.stringify(next[key])
      )
      expect([id, changed]).toEqual([
        id,
        {
          lowerReturn: ['averageROI'],
          higherReturn: ['averageROI'],
          higherInflation: ['averageInflation'],
          longerLife: ['endAge'],
          // Couples only; see survivor.test.ts.
          survivor: ['survivor'],
        }[id],
      ])
    }
    expect(checkOf(params, 'lowerReturn')?.averageROI).toBe(0.06)
    expect(checkOf(params, 'higherInflation')?.averageInflation).toBe(0.031)
  })

  it('moves the bond return along when the portfolio holds bonds', () => {
    const params = { ...DEFAULT_PARAMS, glidePathEnabled: true, bondReturn: 0.03 }
    expect(checkOf(params, 'lowerReturn')).toMatchObject({ averageROI: 0.06, bondReturn: 0.02 })
    expect(checkOf({ ...params, glidePathEnabled: false }, 'lowerReturn')?.bondReturn).toBe(0.03)
  })

  it('keeps items running that last until the end of the plan', () => {
    const [flow] = DEFAULT_PARAMS.cashFlows
    const params = {
      ...DEFAULT_PARAMS,
      endAge: 90,
      cashFlows: [
        { ...flow, id: 'to-the-end', endAge: 90 },
        { ...flow, id: 'limited', endAge: 70 },
        { ...flow, id: 'open', endAge: undefined },
      ],
    }
    const next = checkOf(params, 'longerLife')
    expect(next?.endAge).toBe(95)
    expect(next?.cashFlows.map(({ endAge }) => endAge)).toEqual([95, 70, undefined])
  })

  it('only varies the length of a plan that replays recorded history', () => {
    const params = { ...DEFAULT_PARAMS, marketModel: 'historical' as const }
    expect(buildAssumptionChecks(params).map(({ id }) => id)).toEqual(['longerLife'])
    expect(buildAssumptionChecks({ ...params, endAge: 120 })).toEqual([])
    expect(checkOf({ ...params, endAge: 118 }, 'longerLife')?.endAge).toBe(120)
  })

  it('brackets the plan: less return is worse, more is better', () => {
    const base = runMonteCarloSimulation(DEFAULT_PARAMS).successRate
    const [low, high] = RETURN_CHECKS.map(
      (id) => runMonteCarloSimulation(checkOf(DEFAULT_PARAMS, id)!).successRate
    )
    expect(low).toBeLessThan(base)
    expect(high).toBeGreaterThan(base)
  })
})

describe('formatSimulationRateRange', () => {
  it('uses whole percent in either order', () => {
    expect(formatSimulationRateRange([94.6, 83.8], 'en')).toBe('84–95%')
    expect(formatSimulationRateRange([83.8, 94.6], 'de')).toBe('84–95\u00a0%')
  })
  it('reserves 0 and 100 for the real ends of the scale', () => {
    expect(formatSimulationRateRange([99.8, 99.6], 'en')).toBe('99%')
    expect(formatSimulationRateRange([0.2, 100], 'en')).toBe('1–100%')
    expect(formatSimulationRateRange([100, 100], 'en')).toBe('100%')
    expect(formatSimulationRateRange([0, 0], 'en')).toBe('0%')
  })
})
