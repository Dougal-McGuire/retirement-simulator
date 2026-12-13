import type { SimulationResults } from '@/types'

/** A balance is comparable only at the same age and in the same euros.
 * Subtract the displayed whole euros, as the chart's year reader does. */
export function outcomeDifferences(
  saved: SimulationResults,
  draft: SimulationResults,
  displayReal: boolean
) {
  const real = displayReal && !!saved.assetPercentilesReal && !!draft.assetPercentilesReal
  const before = real ? saved.assetPercentilesReal! : saved.assetPercentiles
  const after = real ? draft.assetPercentilesReal! : draft.assetPercentiles
  const ends = {
    saved: Math.round(before.p50.at(-1)!),
    draft: Math.round(after.p50.at(-1)!),
  }
  const sameEnd = saved.ages.at(-1) === draft.ages.at(-1)
  const savedAges = new Set(saved.ages)
  const age = draft.ages.findLast((value) => savedAges.has(value)) ?? null
  const compare = (metric: 'p50' | 'p10') => {
    if (age === null) return null
    const a = Math.round(before[metric][saved.ages.indexOf(age)])
    const b = Math.round(after[metric][draft.ages.indexOf(age)])
    return { saved: a, draft: b, change: b - a }
  }
  return { real, ends, sameEnd, age, median: compare('p50'), p10: compare('p10') }
}
