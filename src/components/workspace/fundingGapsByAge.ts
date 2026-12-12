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
export function fundingGapsByAge(
  ages: readonly number[],
  cumulative: readonly number[] | undefined,
  paths: number,
  affected: number
): FundingGapTimeline | null {
  if (
    !Number.isSafeInteger(paths) ||
    paths < 1 ||
    !Number.isSafeInteger(affected) ||
    affected < 1 ||
    affected > paths ||
    ages.length < 2 ||
    !Array.isArray(cumulative) ||
    cumulative.length !== ages.length
  )
    return null

  const rows: FundingGapTimeline['rows'] = []
  let previous = 0
  let firstAge: number | undefined
  let peakAge = ages[0]
  let peakCount = 0
  for (let i = 0; i < ages.length; i++) {
    const age = ages[i]
    const fraction = cumulative[i]
    if (
      !Number.isInteger(age) ||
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
    if (first > 0) firstAge ??= age
    if (first > peakCount) {
      peakCount = first
      peakAge = age
    }
    previous = byAge
  }
  if (previous !== affected || firstAge === undefined) return null
  return { rows, firstAge, peakAge, peakCount }
}
