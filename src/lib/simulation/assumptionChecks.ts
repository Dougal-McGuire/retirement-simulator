import { firstDeathMedianAge } from '@/lib/longevity/lifeTable'
import type { SimulationParams } from '@/types'

/** One percentage point: wide enough to matter, small enough to be plausible. */
const POINT = 0.01
const LONGER_LIFE_YEARS = 5
/** The engine's last possible year. */
const MAX_END_AGE = 120

/** "Große Witwenrente": § 67 SGB VI, for marriages under the law since 2002. */
export const SURVIVOR_PENSION_SHARE = 0.55
/**
 * What one person needs of a couple's budget. The modified OECD scale says
 * two thirds (1 / 1.5); rent, heating and insurance rarely shrink that far.
 */
export const SURVIVOR_BUDGET_SHARE = 0.7

export type AssumptionCheckId =
  | 'lowerReturn'
  | 'higherReturn'
  | 'higherInflation'
  | 'longerLife'
  | 'survivor'

export interface AssumptionCheck {
  id: AssumptionCheckId
  params: SimulationParams
}

/** The two checks behind the range beside the success rate. */
export const RETURN_CHECKS: readonly AssumptionCheckId[] = ['lowerReturn', 'higherReturn']

/** Adding decimal points must not leave 0.060000000000000005 in a label. */
const shift = (value: number, by: number) => Math.round((value + by) * 1e6) / 1e6

function withReturn(params: SimulationParams, by: number): SimulationParams {
  return {
    ...params,
    averageROI: shift(params.averageROI, by),
    // With the glide path on the portfolio also holds bonds. "One point less
    // return" is a statement about the whole portfolio.
    ...(params.glidePathEnabled ? { bondReturn: shift(params.bondReturn, by) } : {}),
  }
}

/** An item that runs to the end of the plan keeps doing so in a longer one. */
function withLongerLife(params: SimulationParams): SimulationParams {
  const endAge = Math.min(MAX_END_AGE, params.endAge + LONGER_LIFE_YEARS)
  return {
    ...params,
    endAge,
    cashFlows: (params.cashFlows ?? []).map((flow) =>
      flow.frequency !== 'once' && flow.endAge !== undefined && flow.endAge >= params.endAge
        ? { ...flow, endAge }
        : flow
    ),
  }
}

/**
 * The success rate is only as good as the assumptions behind it. More paths
 * narrow the sampling error of a rate, never the doubt about a 7 % return.
 * Each check changes one assumption the reader cannot know and keeps
 * everything else, including the random numbers and the number of paths.
 *
 * Recorded history already contains its returns and its inflation, so only
 * the length of the plan is open there.
 */
export function buildAssumptionChecks(params: SimulationParams): AssumptionCheck[] {
  const checks: AssumptionCheck[] = []
  if (params.marketModel !== 'historical') {
    checks.push(
      { id: 'lowerReturn', params: withReturn(params, -POINT) },
      { id: 'higherReturn', params: withReturn(params, POINT) },
      {
        id: 'higherInflation',
        params: { ...params, averageInflation: shift(params.averageInflation, POINT) },
      }
    )
  }
  if (params.endAge < MAX_END_AGE) checks.push({ id: 'longerLife', params: withLongerLife(params) })
  const fromAge = params.householdType === 'couple' ? firstDeathMedianAge(params.currentAge) : null
  if (fromAge !== null && fromAge > params.retirementAge && fromAge <= params.endAge) {
    checks.push({
      id: 'survivor',
      params: {
        ...params,
        survivor: {
          fromAge,
          budgetShare: SURVIVOR_BUDGET_SHARE,
          pensionShare: SURVIVOR_PENSION_SHARE,
        },
      },
    })
  }
  return checks
}
