import { View, Svg, Path, Line, Text as SvgText, G, Rect } from '@react-pdf/renderer'
import { tokens } from './styles'
import { fitLabel } from './fonts'
import { fmtCompactCurrency, fmtCurrency } from '@/lib/pdf-generator/formatters'

function scaleLinear(domain: [number, number], range: [number, number]) {
  const [d0, d1] = domain
  const [r0, r1] = range
  const span = d1 - d0 || 1
  return (value: number) => {
    const t = (value - d0) / span
    return r0 + t * (r1 - r0)
  }
}

/** Round a raw step to a "nice" value (1 / 2 / 2.5 / 5 x 10^n). */
function niceStep(rawStep: number): number {
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const residual = rawStep / magnitude
  let nice: number
  if (residual <= 1) nice = 1
  else if (residual <= 2) nice = 2
  else if (residual <= 2.5) nice = 2.5
  else if (residual <= 5) nice = 5
  else nice = 10
  return nice * magnitude
}

/** Generate nice, rounded axis ticks covering [min, max]. */
function niceTicks(min: number, max: number, targetCount = 5): number[] {
  if (min === max) return [min]
  const step = niceStep((max - min) / Math.max(1, targetCount))
  const start = Math.floor(min / step) * step
  const end = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = start; v <= end + step / 2; v += step) {
    // Avoid -0
    ticks.push(Math.abs(v) < step / 1e6 ? 0 : v)
  }
  return ticks
}

function intlLocaleOf(locale: string): string {
  return locale === 'en' ? 'en-US' : 'de-DE'
}

/**
 * Currency label for SVG text nodes. react-pdf's SVG text renderer does not
 * handle narrow/no-break spaces (U+202F / U+00A0), so replace them with a
 * regular space.
 */
function svgCurrency(value: number, intlLocale: string, endpoint = false): string {
  // German only abbreviates at millions ("Mio."); below that, compact notation
  // drops digit grouping (e.g. "6000 EUR"), so use the standard grouped format.
  const formatted =
    (endpoint && Math.abs(value) < 10_000_000) ||
    (intlLocale.startsWith('de') && Math.abs(value) < 1_000_000)
      ? fmtCurrency(value, intlLocale)
      : fmtCompactCurrency(value, intlLocale)
  return formatted.replace(/[\u202f\u00a0]/g, ' ')
}

// Keep the dashed percentile boundaries readable in monochrome.
const CHART_COLORS = {
  band: tokens.colors.accent[100],
  median: tokens.colors.accent[600],
  bound: tokens.colors.ink[500],
  grid: tokens.colors.ink[150],
  axis: tokens.colors.ink[300],
  axisText: tokens.colors.ink[500],
  zero: tokens.colors.ink[400],
  marker: tokens.colors.brand.marker,
  risk: tokens.colors.danger[600],
}

const BOUND_DASH = '2.5,2'

interface ProjectionChartProps {
  data: Array<{ age: number; p10: number; p50: number; p90: number }>
  width?: number
  height?: number
  locale?: string
  retireAge?: number
  pensionAge?: number
  /**
   * Age by which a tenth of the runs can no longer pay for a year's spending
   * (`projections.exhaustionAge`), marked in red when present. Not the age the
   * P10 balance reaches zero — that is visible in the band itself.
   */
  depletionAge?: number
  /** Which euro the values are in, e.g. "€ · nominal"; printed right of the legend. */
  unitLabel?: string
  /** On the cover label all three values at the end of the plan. */
  cover?: boolean
}

export function ProjectionChart({
  data,
  width = 480,
  height = 220,
  locale = 'de',
  retireAge,
  pensionAge,
  depletionAge,
  unitLabel,
  cover = false,
}: ProjectionChartProps) {
  if (!data || data.length < 2) {
    return (
      <View style={{ width, height, justifyContent: 'center', alignItems: 'center' }}>
        <SvgText style={{ fontSize: 10, color: tokens.colors.ink[500] }}>
          {locale === 'de' ? 'Keine Daten verfügbar' : 'No data available'}
        </SvgText>
      </View>
    )
  }

  const intlLocale = intlLocaleOf(locale)
  const isGerman = locale !== 'en'
  const margin = cover
    ? { top: 24, right: 96, bottom: 23, left: 55 }
    : { top: 37, right: 12, bottom: 26, left: 58 }
  const chartWidth = width - margin.left - margin.right
  const chartHeight = height - margin.top - margin.bottom

  const ages = data.map((d) => d.age)
  const allValues = data.flatMap((d) => [d.p10, d.p50, d.p90, 0])
  const minAge = Math.min(...ages)
  const maxAge = Math.max(...ages)

  const yTickValues = niceTicks(Math.min(...allValues), Math.max(...allValues), cover ? 4 : 5)
  const minValue = yTickValues[0]
  const maxValue = yTickValues[yTickValues.length - 1]

  const x = scaleLinear([minAge, maxAge], [0, chartWidth])
  const y = scaleLinear([minValue, maxValue], [chartHeight, 0])

  const toPath = (values: number[]) =>
    data
      .map(
        (point, i) => `${i === 0 ? 'M' : 'L'} ${x(point.age).toFixed(1)} ${y(values[i]).toFixed(1)}`
      )
      .join(' ')

  const p10 = data.map((d) => d.p10)
  const p50 = data.map((d) => d.p50)
  const p90 = data.map((d) => d.p90)
  const p10Path = toPath(p10)
  const p50Path = toPath(p50)
  const p90Path = toPath(p90)

  const areaPath = [
    ...data.map((point, i) => `L ${x(point.age).toFixed(1)} ${y(p90[i]).toFixed(1)}`),
    ...[...data].reverse().map((point, i) => {
      const idx = data.length - i - 1
      return `L ${x(point.age).toFixed(1)} ${y(p10[idx]).toFixed(1)}`
    }),
  ]
  areaPath[0] = areaPath[0].replace(/^L/, 'M')

  // Always show both ends. Thin interior ticks rather than putting the
  // final age on top of a neighbouring year.
  const xTicks = [minAge]
  const ageStep = Math.max(1, Math.ceil(niceStep((maxAge - minAge) / (chartWidth / 30))))
  for (let age = Math.ceil(minAge / ageStep) * ageStep; age < maxAge; age += ageStep) {
    if (x(age) >= 20 && x(age) <= chartWidth - 20) xTicks.push(age)
  }
  if (maxAge !== minAge) xTicks.push(maxAge)

  // Keep the labels in order and separated even where two or three
  // percentiles converge. The connectors still start at the actual values.
  const last = data[data.length - 1]
  const middle = Math.max(39, Math.min(chartHeight - 39, y(last.p50)))
  const endpoints = [
    { label: 'P90', value: last.p90, top: Math.min(middle - 29, Math.max(9, y(last.p90))) },
    { label: 'Median', value: last.p50, top: middle },
    {
      label: 'P10',
      value: last.p10,
      top: Math.max(middle + 29, Math.min(chartHeight - 10, y(last.p10))),
    },
  ]

  const markers: Array<{ age: number; label: string }> = []
  if (retireAge && retireAge > minAge && retireAge < maxAge) {
    markers.push({
      age: retireAge,
      label: isGerman ? `Ruhestand ${retireAge}` : `Retire ${retireAge}`,
    })
  }
  if (pensionAge && pensionAge > minAge && pensionAge < maxAge && pensionAge !== retireAge) {
    markers.push({
      age: pensionAge,
      label: isGerman ? `Rente ${pensionAge}` : `Pension ${pensionAge}`,
    })
  }

  // The marker nearest the right edge can extend to the left. Stagger
  // labels only when the two text boxes would touch.
  const markerLayout = markers.map(({ age, label }) => {
    const at = x(age)
    const width = label.length * 4.5
    const anchor: 'end' | 'start' = at + width > chartWidth ? 'end' : 'start'
    const left = anchor === 'end' ? at - width : at
    return { age, label, at, left, right: left + width, anchor }
  })
  const [a, b] = markerLayout
  const stagger = a && b && a.left < b.right + 4 && b.left < a.right + 4

  const legendItems = [
    {
      type: 'line' as const,
      color: CHART_COLORS.median,
      width: 2,
      label: 'Median (P50)',
    },
    {
      type: 'swatch' as const,
      color: CHART_COLORS.band,
      label: isGerman ? 'P10–P90 (mittlere 80 %)' : 'P10–P90 (middle 80%)',
    },
    {
      type: 'dashed' as const,
      color: CHART_COLORS.bound,
      width: 0.9,
      label: isGerman ? 'Bandgrenzen' : 'Band bounds',
    },
  ]

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <G transform={`translate(${margin.left},${margin.top})`}>
          {/* Horizontal gridlines */}
          {yTickValues.map((tick) => (
            <Line
              key={`gy-${tick}`}
              x1={0}
              y1={y(tick)}
              x2={chartWidth}
              y2={y(tick)}
              stroke={tick === 0 ? CHART_COLORS.zero : CHART_COLORS.grid}
              strokeWidth={tick === 0 ? 0.9 : 0.5}
            />
          ))}

          {/* Confidence band + percentile lines */}
          <Path d={`${areaPath.join(' ')} Z`} fill={CHART_COLORS.band} fillOpacity={0.85} />
          <Path
            d={p10Path}
            stroke={CHART_COLORS.bound}
            strokeWidth={0.9}
            strokeDasharray={BOUND_DASH}
            fill="none"
          />
          <Path
            d={p90Path}
            stroke={CHART_COLORS.bound}
            strokeWidth={0.9}
            strokeDasharray={BOUND_DASH}
            fill="none"
          />
          {markerLayout.map(({ age, label, at, anchor }, i) => {
            return (
              <G key={`marker-${age}`}>
                <Line
                  x1={at}
                  y1={-2}
                  x2={at}
                  y2={chartHeight}
                  stroke={CHART_COLORS.marker}
                  strokeWidth={0.9}
                  strokeDasharray="3,2"
                />
                <SvgText
                  x={at}
                  y={stagger && i === 0 ? -15 : -5}
                  style={{
                    fontSize: 8,
                    fontWeight: 600,
                    fill: CHART_COLORS.marker,
                    textAnchor: anchor,
                  }}
                >
                  {label}
                </SvgText>
              </G>
            )
          })}

          {cover &&
            endpoints.map(({ label, value, top }) => {
              const median = label === 'Median'
              const color = median ? CHART_COLORS.median : CHART_COLORS.bound
              return (
                <G key={label}>
                  <Path
                    d={`M ${chartWidth} ${y(value)} l 4 0 L ${chartWidth + 15} ${top} l 5 0`}
                    fill="none"
                    stroke={color}
                    strokeWidth={median ? 1.35 : 0.75}
                  />
                  <SvgText
                    x={chartWidth + 24}
                    y={top - 2}
                    style={{ fontSize: 7.5, fill: color, fontWeight: 600 }}
                  >
                    {label}
                  </SvgText>
                  <SvgText
                    x={chartWidth + 24}
                    y={top + 9}
                    style={{
                      fontSize: 9.5,
                      fill: median ? tokens.colors.accent[700] : tokens.colors.ink[900],
                      fontWeight: median ? 700 : 600,
                    }}
                  >
                    {svgCurrency(value, intlLocale, true)}
                  </SvgText>
                </G>
              )
            })}

          <Path d={p50Path} stroke={CHART_COLORS.median} strokeWidth={2} fill="none" />

          {/* Where the stress case goes short — the only place red appears in a figure. */}
          {depletionAge !== undefined && depletionAge >= minAge && depletionAge <= maxAge && (
            <G>
              <Line
                x1={x(depletionAge)}
                y1={y(0) - 9}
                x2={x(depletionAge)}
                y2={y(0) + 9}
                stroke={CHART_COLORS.risk}
                strokeWidth={1.2}
              />
              <SvgText
                x={x(depletionAge) < 121 ? x(depletionAge) + 4 : x(depletionAge) - 4}
                y={chartHeight + 22}
                style={{
                  fontSize: 7,
                  fill: CHART_COLORS.risk,
                  textAnchor: x(depletionAge) < 121 ? 'start' : 'end',
                }}
              >
                {isGerman
                  ? `Stressfall: Lücke ab ${depletionAge}`
                  : `Stress case: shortfall from ${depletionAge}`}
              </SvgText>
            </G>
          )}

          {/* Axes */}
          <Line
            x1={0}
            y1={chartHeight}
            x2={chartWidth}
            y2={chartHeight}
            stroke={CHART_COLORS.axis}
            strokeWidth={0.8}
          />

          {/* Y labels */}
          {yTickValues.map((tick) => (
            <SvgText
              key={`ly-${tick}`}
              x={-6}
              y={y(tick) + 2.5}
              style={{
                fontSize: cover ? 8 : 7.5,
                fill: CHART_COLORS.axisText,
                textAnchor: 'end',
              }}
            >
              {svgCurrency(tick, intlLocale)}
            </SvgText>
          ))}

          {/* X labels */}
          {xTicks.map((tick) => (
            <SvgText
              key={`lx-${tick}`}
              x={x(tick)}
              y={chartHeight + 11}
              style={{
                fontSize: cover ? 8 : 7.5,
                fill: CHART_COLORS.axisText,
                textAnchor: 'middle',
              }}
            >
              {tick}
            </SvgText>
          ))}
          <SvgText
            x={-13}
            y={chartHeight + 11}
            style={{ fontSize: cover ? 8 : 7.5, fill: tokens.colors.ink[500], textAnchor: 'end' }}
          >
            {isGerman ? 'Alter' : 'Age'}
          </SvgText>
        </G>

        {/* Legend */}
        {!cover && (
          <G transform={`translate(${margin.left}, 6)`}>
            {(() => {
              let offset = 0
              return legendItems.map((item, index) => {
                const start = offset
                const labelWidth = item.label.length * 3.4
                offset += 16 + labelWidth + 12
                return (
                  <G key={index} transform={`translate(${start}, 0)`}>
                    {item.type === 'swatch' ? (
                      <Rect x={0} y={0} width={9} height={7} fill={item.color} />
                    ) : (
                      <Line
                        x1={0}
                        y1={3.5}
                        x2={11}
                        y2={3.5}
                        stroke={item.color}
                        strokeWidth={item.width}
                        strokeDasharray={item.type === 'dashed' ? BOUND_DASH : undefined}
                      />
                    )}
                    <SvgText x={14} y={6} style={{ fontSize: 6.5, fill: tokens.colors.ink[600] }}>
                      {item.label}
                    </SvgText>
                  </G>
                )
              })
            })()}
          </G>
        )}

        {/* Unit of the y axis, right-aligned on the legend row */}
        {unitLabel && (
          <SvgText
            x={width - margin.right}
            y={12}
            style={{
              fontSize: 6.5,
              fontWeight: 600,
              fill: tokens.colors.ink[600],
              textAnchor: 'end',
            }}
          >
            {unitLabel}
          </SvgText>
        )}
      </Svg>
    </View>
  )
}

// ---------------------------------------------------------------------------
// Spending breakdown — horizontal bars with full-width tracks
// ---------------------------------------------------------------------------

interface SpendingChartProps {
  categories: Array<{ label: string; annualAmount: number }>
  width?: number
  height?: number
  locale?: string
}

export function SpendingChart({
  categories,
  width = 480,
  height = 180,
  locale = 'de',
}: SpendingChartProps) {
  const intlLocale = intlLocaleOf(locale)
  // ReportContent already orders these by decreasing annual cost.
  const rows = categories.filter((entry) => entry.annualAmount > 0).slice(0, 5)

  if (!rows.length) {
    return (
      <View style={{ width, height, justifyContent: 'center', alignItems: 'center' }}>
        <SvgText style={{ fontSize: 10, color: tokens.colors.ink[500] }}>
          {locale === 'de' ? 'Keine Ausgaben vorhanden' : 'No expenses available'}
        </SvgText>
      </View>
    )
  }

  const margin = { top: 4, right: 58, bottom: 4, left: 118 }
  const chartWidth = width - margin.left - margin.right
  const barHeight = 11
  const gap = 8
  const chartHeight = rows.length * (barHeight + gap) - gap
  const totalHeight = chartHeight + margin.top + margin.bottom
  const maxValue = Math.max(...rows.map((row) => row.annualAmount), 1)
  const x = scaleLinear([0, maxValue], [0, chartWidth])

  return (
    <View style={{ width, height: totalHeight }}>
      <Svg width={width} height={totalHeight} viewBox={`0 0 ${width} ${totalHeight}`}>
        <G transform={`translate(${margin.left}, ${margin.top})`}>
          {rows.map((row, index) => {
            const yPos = index * (barHeight + gap)
            const barWidth = Math.max(x(row.annualAmount), 1)
            return (
              <G key={`${row.label}-${index}`}>
                <SvgText
                  x={-8}
                  y={yPos + barHeight / 2 + 2.5}
                  style={{ fontSize: 7, fill: tokens.colors.ink[700], textAnchor: 'end' }}
                >
                  {fitLabel(row.label, margin.left - 10, 24)}
                </SvgText>

                {/* Track */}
                <Rect
                  x={0}
                  y={yPos}
                  width={chartWidth}
                  height={barHeight}
                  rx={2}
                  fill={tokens.colors.ink[100]}
                />
                {/* Bar */}
                <Rect
                  x={0}
                  y={yPos}
                  width={barWidth}
                  height={barHeight}
                  rx={2}
                  fill={index === 0 ? tokens.colors.accent[600] : tokens.colors.accent[500]}
                />

                <SvgText
                  x={chartWidth + 8}
                  y={yPos + barHeight / 2 + 2.5}
                  style={{ fontSize: 7, fill: tokens.colors.ink[600] }}
                >
                  {svgCurrency(row.annualAmount, intlLocale)}
                </SvgText>
              </G>
            )
          })}
        </G>
      </Svg>
    </View>
  )
}
