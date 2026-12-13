import type { SimulationResults } from '@/types'
import { effectiveRunCount, observedSuccessPercent } from '@/lib/simulation/context'
import { fundingCountsByAge } from './fundingGapsByAge'

export type Coverage = {
  paths: number
  rows: { age: number; covered: number; first: number; rate: number }[]
  firstAge: number | null
  tenth: number | null
  median: number | null
}

/** A path counts as covered only if it never missed the requested
 * spending through this age, irrespective of how much it left at the end. */
export function coverageByAge(
  ages: readonly number[],
  cumulative: readonly number[] | undefined,
  paths: number,
  affected?: number
): Coverage | null {
  const counts = fundingCountsByAge(ages, cumulative, paths, affected)
  if (!counts) return null
  return {
    paths,
    rows: counts.map(({ age, byAge, first }) => {
      const covered = paths - byAge
      return { age, covered, first, rate: observedSuccessPercent(covered, paths) }
    }),
    firstAge: counts.find((row) => row.first > 0)?.age ?? null,
    tenth: counts.find((row) => row.byAge * 10 >= paths)?.age ?? null,
    median: counts.find((row) => row.byAge * 2 >= paths)?.age ?? null,
  }
}

export function spendingCoverage(results: SimulationResults | null) {
  if (!results) return null
  const { ages, depletionByAge, shortfallDetails, params } = results
  if (ages[0] !== params.currentAge || ages.at(-1) !== params.endAge) return null
  return coverageByAge(
    ages,
    depletionByAge,
    shortfallDetails?.paths ?? effectiveRunCount(params),
    shortfallDetails?.funding?.affectedPaths
  )
}

export function coverageAt(series: Coverage, age: number) {
  return series.rows[age - series.rows[0].age] ?? null
}

/** Never compare two different ages. Return the nearest shared year
 * only when there is one, for an explicit jump to that year. */
export function sharedAge(current: Coverage, saved: Coverage, age: number) {
  const from = Math.max(current.rows[0].age, saved.rows[0].age)
  const until = Math.min(current.rows.at(-1)!.age, saved.rows.at(-1)!.age)
  return until < from ? null : Math.max(from, Math.min(until, age))
}
