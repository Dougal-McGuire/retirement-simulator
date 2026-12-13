export interface FundingGapTimeline {
  /** Years refer to the first gap in each path, even if spending recovers. */
  rows: { age: number; first: number; byAge: number }[]
  firstAge: number
  peakAge: number
  peakCount: number
}

/**
 * The engine reports the cumulative share of paths with a funding gap.
 * Convert the shares to whole paths before differencing. Success rate also
 * includes bequest misses and cannot be used to reconstruct these counts.
 * Older results may lack the series. Incomplete data still gets the summary.
 */
export function fundingCountsByAge(
  ages: readonly number[],
  cumulative: readonly number[] | undefined,
  paths: number,
  affected?: number
): FundingGapTimeline['rows'] | null {
  if (
    !Number.isSafeInteger(paths) ||
    paths < 1 ||
    (affected !== undefined &&
      (!Number.isSafeInteger(affected) || affected < 0 || affected > paths)) ||
    ages.length < 2 ||
    !Array.isArray(cumulative) ||
    cumulative.length !== ages.length
  )
    return null

  const rows: FundingGapTimeline['rows'] = []
  let previous = 0
  for (let i = 0; i < ages.length; i++) {
    const age = ages[i]
    const fraction = cumulative[i]
    if (
      !Number.isSafeInteger(age) ||
      age !== ages[0] + i ||
      !Number.isFinite(fraction) ||
      fraction < 0 ||
      fraction > 1
    )
      return null
    const raw = fraction * paths
    const byAge = Math.round(raw)
    if (Math.abs(raw - byAge) > 1e-6 || byAge < previous) return null
    const first = byAge - previous
    rows.push({ age, first, byAge })
    previous = byAge
  }
  return affected === undefined || previous === affected ? rows : null
}

export function fundingGapsByAge(
  ages: readonly number[],
  cumulative: readonly number[] | undefined,
  paths: number,
  affected: number
): FundingGapTimeline | null {
  if (!Number.isSafeInteger(affected) || affected < 1) return null
  const rows = fundingCountsByAge(ages, cumulative, paths, affected)
  if (!rows) return null
  const firstAge = rows.find((row) => row.first > 0)!.age
  const peak = rows.reduce((best, row) => (row.first > best.first ? row : best))
  return { rows, firstAge, peakAge: peak.age, peakCount: peak.first }
}
