/**
 * Pure geometry for the compact fan chart (design handoff, screens 1b/1c).
 *
 * The chart is a fixed 1000×300 viewBox stretched to its container
 * (`preserveAspectRatio="none"` + `vector-effect: non-scaling-stroke`), so all
 * math here works in viewBox units and percentages — no DOM measuring.
 */

export const FAN_W = 1000
export const FAN_H = 300

/**
 * How strongly the saved plan's band outline is drawn (`--viz-ghost` at this
 * opacity): quieter than its dashed median, and still 3:1 against the chart's
 * surface and the draft's outer band in both colour schemes
 * (`src/lib/__tests__/contrast.test.ts`).
 */
export const GHOST_OUTLINE_OPACITY = 0.85

export interface FanGridLine {
  /** viewBox y of the horizontal rule. */
  y: number
  /** CSS `top` of the floating label, as a percentage string. */
  topPct: string
  /** Euro value the rule marks (raw; the caller formats it). */
  value: number
}

export interface FanAxisTick {
  /** CSS `left` as a percentage string. */
  leftPct: string
  age: number
}

export interface FanGeometry {
  ymax: number
  /** Index in the age series → viewBox x. */
  x: (index: number) => number
  /** Euro value → viewBox y, clamped to the plot. */
  y: (value: number) => number
  /** Age → CSS left percentage (for vertical markers/labels). */
  agePct: (age: number) => string
  /** Age → viewBox x (for vertical marker lines). */
  ageX: (age: number) => number
  line: (series: number[]) => string
  band: (lower: number[], upper: number[]) => string
  /**
   * A series on its own age grid (the saved plan under a draft that moved
   * the current age or the horizon), drawn where its ages fall on this
   * chart's axis and cut to the visible range. Empty when nothing overlaps.
   */
  lineByAge: (seriesAges: number[], series: number[]) => string
  bandByAge: (seriesAges: number[], lower: number[], upper: number[]) => string
  gridLines: FanGridLine[]
  axisTicks: FanAxisTick[]
}

/** A year takes the same horizontal space in every plan, including
 * years outside the reference plan and gaps between disjoint plans. */
export function comparisonAges(timelines: readonly (readonly number[])[]): number[] {
  const years = timelines.flat()
  if (!years.length) return []
  const first = Math.min(...years)
  return Array.from({ length: Math.max(...years) - first + 1 }, (_, index) => first + index)
}

/** The largest finite value in any of the series (0 for none). */
export function seriesPeak(allSeries: readonly (readonly number[])[]): number {
  let peak = 0
  for (const series of allSeries) {
    for (const value of series) {
      if (Number.isFinite(value) && value > peak) peak = value
    }
  }
  return peak
}

/** A series on its own age grid, cut to `[firstAge, lastAge]`. */
export function sliceByAge(
  seriesAges: readonly number[],
  series: readonly number[],
  firstAge: number,
  lastAge: number
): number[] {
  return series.filter((_, index) => seriesAges[index] >= firstAge && seriesAges[index] <= lastAge)
}

/** The first 1–2–2.5–5 step that fits at most six rules, including
 * balances below €100k and the peaks of long nominal projections. */
function pickGridStep(ymax: number): number {
  const minimum = ymax / 6
  const unit = 10 ** Math.floor(Math.log10(minimum))
  return ([1, 2, 2.5, 5].find((factor) => factor * unit >= minimum) ?? 10) * unit
}

/**
 * `minPeak` raises the scale to at least that value: the peak a held scale
 * has seen, so the axis stands still while a draft moves under it.
 * Difference charts include zero and leave room for negative balances
 * relative to the reference plan, even if every difference is negative.
 */
export function buildFanGeometry(
  ages: number[],
  allSeries: number[][],
  options: { minPeak?: number; difference?: boolean } = {}
): FanGeometry {
  const n = Math.max(2, ages.length)
  const firstAge = ages[0] ?? 0
  const lastAge = ages[ages.length - 1] ?? firstAge + 1
  const span = Math.max(1, lastAge - firstAge)

  const peak = Math.max(seriesPeak(allSeries), options.minPeak ?? 0)
  // 6% headroom, mirroring the mockup, and a floor so an empty result set
  // still yields a drawable scale.
  let ymax = Math.max(1, peak) * 1.06
  let ymin = 0
  if (options.difference) {
    let bottom = 0
    for (const series of allSeries) {
      for (const value of series) if (Number.isFinite(value)) bottom = Math.min(bottom, value)
    }
    const margin = (peak - bottom) * 0.06
    // Identical medians have just one level. Keep the reference in
    // the middle rather than labelling an arbitrary range of amounts.
    ymax = peak + (margin || 1)
    ymin = bottom - (margin || 1)
  }
  const height = ymax - ymin
  const x = (index: number) => (index / (n - 1)) * FAN_W
  const y = (value: number) =>
    FAN_H - ((Math.max(ymin, Math.min(value, ymax)) - ymin) / height) * FAN_H
  const ageX = (age: number) => ((age - firstAge) / span) * FAN_W
  const agePct = (age: number) => (((age - firstAge) / span) * 100).toFixed(1) + '%'

  const line = (series: number[]) =>
    'M' + series.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' L')

  // Upper edge left→right, then lower edge right→left, closed.
  const band = (lower: number[], upper: number[]) =>
    line(upper) +
    ' L' +
    lower
      .map((_, index) => {
        const i = lower.length - 1 - index
        return `${x(i).toFixed(1)},${y(lower[i]).toFixed(1)}`
      })
      .join(' L') +
    ' Z'

  const pointsByAge = (seriesAges: number[], series: number[]) => {
    const points: string[] = []
    series.forEach((value, index) => {
      const age = seriesAges[index]
      if (age === undefined || age < firstAge || age > lastAge) return
      points.push(`${ageX(age).toFixed(1)},${y(value).toFixed(1)}`)
    })
    return points
  }
  const lineByAge = (seriesAges: number[], series: number[]) => {
    const points = pointsByAge(seriesAges, series)
    return points.length > 1 ? 'M' + points.join(' L') : ''
  }
  const bandByAge = (seriesAges: number[], lower: number[], upper: number[]) => {
    const top = pointsByAge(seriesAges, upper)
    const bottom = pointsByAge(seriesAges, lower)
    if (top.length < 2 || bottom.length !== top.length) return ''
    return 'M' + top.concat(bottom.reverse()).join(' L') + ' Z'
  }

  const step = options.difference ? Math.max(1, pickGridStep(height)) : pickGridStep(ymax)
  const gridLines: FanGridLine[] = []
  const first = options.difference ? Math.floor(ymin / step) + 1 : 1
  for (let i = first; i * step < ymax; i++) {
    const value = i * step
    const gy = y(value)
    gridLines.push({ y: gy, topPct: ((gy / FAN_H) * 100).toFixed(2) + '%', value })
  }

  // The endpoints always describe the actual window, even at a tight
  // zoom. Leave enough room around each date on a phone-sized plot.
  const axisTicks: FanAxisTick[] = []
  if (ages.length > 0) {
    const tick = (age: number) => axisTicks.push({ age, leftPct: agePct(age) })
    const step = span <= 9 ? 1 : span <= 18 ? 2 : span <= 45 ? 5 : 10
    const margin = Math.ceil(span / 11)
    tick(firstAge)
    for (
      let age = Math.ceil((firstAge + margin) / step) * step;
      age <= lastAge - margin;
      age += step
    ) {
      tick(age)
    }
    if (lastAge > firstAge) tick(lastAge)
  }

  return { ymax, x, y, agePct, ageX, line, band, lineByAge, bandByAge, gridLines, axisTicks }
}

/**
 * Sparkline path for the KPI strip: 60×22 viewBox, 1-unit inset, normalised to
 * the series' own min/max (a flat series draws a flat line mid-band).
 */
export function sparklinePath(values: number[]): string {
  if (values.length === 0) return ''
  if (values.length === 1) return sparklinePath([values[0], values[0]])
  const max = Math.max(...values)
  const min = Math.min(...values)
  const range = max - min
  return (
    'M' +
    values
      .map((value, index) => {
        const px = (index / (values.length - 1)) * 58 + 1
        const py = range > 0 ? 20 - ((value - min) / range) * 17 : 11
        return `${px.toFixed(1)},${py.toFixed(1)}`
      })
      .join(' L')
  )
}
