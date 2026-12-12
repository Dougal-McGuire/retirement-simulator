export interface ChartIndexRange {
  startIndex: number
  endIndex: number
}

/** Phases follow the draft. A manual selection refers to actual ages, so
 * changing the current age does not slide the window along the timeline. */
export type AgeWindow = 'all' | 'work' | 'retirement' | { from: number; to: number }

export function ageWindow(
  view: AgeWindow,
  ages: readonly number[],
  retirementAge: number
): ChartIndexRange {
  const full = { startIndex: 0, endIndex: Math.max(0, ages.length - 1) }
  if (view === 'all' || ages.length < 2) return full
  const from = typeof view === 'object' ? view.from : view === 'work' ? ages[0] : retirementAge
  const to =
    typeof view === 'object' ? view.to : view === 'work' ? retirementAge - 1 : ages[full.endIndex]
  const startIndex = ages.findIndex((age) => age >= from)
  const endIndex = ages.findLastIndex((age) => age <= to)
  // Drawing a year-to-year path needs two points. A shorter phase can
  // arise after moving the retirement date to next year.
  return startIndex >= 0 && endIndex > startIndex ? { startIndex, endIndex } : full
}

export function clampChartRange(range: ChartIndexRange, length: number): ChartIndexRange {
  if (length <= 0) return { startIndex: 0, endIndex: 0 }
  const startIndex = Math.max(0, Math.min(range.startIndex, length - 1))
  const endIndex = Math.max(startIndex, Math.min(range.endIndex, length - 1))
  return { startIndex, endIndex }
}

export function sliceChartRange<T>(data: T[], range: ChartIndexRange): T[] {
  if (data.length === 0) return []
  const safe = clampChartRange(range, data.length)
  return data.slice(safe.startIndex, safe.endIndex + 1)
}
