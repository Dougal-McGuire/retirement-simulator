'use client'

import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useFormatter, useTranslations } from 'next-intl'
import type { SpendingCorridorPoint } from '@/lib/simulation/spendingCorridor'
import { usePhoneLayout } from '@/lib/hooks/useMediaQuery'
import {
  axisTick,
  brushChrome,
  chartInk,
  ChartLegend,
  ChartTooltipCard,
  fanHue,
  measureAxisWidth,
  niceCeil,
  withAlpha,
  type LegendItem,
  type TooltipRow,
} from '@/components/charts/chartTheme'
import { clampChartRange, sliceChartRange, type ChartIndexRange } from './chartRange'

export interface SpendingCorridorChartProps {
  points: SpendingCorridorPoint[]
  retirementAge: number
  legalRetirementAge: number
  hasFloor: boolean
  hasCeiling: boolean
  formatCurrency: (value: number) => string
  formatCurrencyShort: (value: number) => string
  /** The chart's heading; shares a row with the scale control. */
  title?: ReactNode
}

type ScaleMode = 'focus' | 'full'

/** Below this the plot is unreadable; the frame then waits for a real width. */
const MIN_PLOT_WIDTH = 160
const MIN_PLOT_HEIGHT = 200
/** The rate line's own ink: apart from the spending hue, the floor and the ceiling. */
const RATE_COLOR = 'var(--viz-5)'
const RATE_AXIS = 'rate'
/** What pensions and other income cover: a quiet fill from the floor of the plot. */
const INCOME_RGB = '--viz-teal-rgb'

/** The rate to plot at one age: the rule's own, else the realised gross draw. */
const plottedRate = (point: SpendingCorridorPoint) =>
  point.ruleWithdrawalRate ?? point.withdrawalRateMean

/**
 * The Entnahme section's one spending chart: the P10–P90 band of simulated
 * (paid) spending, its median, and the floor and ceiling the rule itself
 * promises. The rule's own withdrawal rate (mean portfolio-funded baseline ÷
 * mean portfolio the rule measured) runs as a second line against a percent
 * axis on the right; results booked before the engine recorded it plot the
 * realised gross draw instead, under its own label.
 *
 * The plot follows its frame's width exactly, down to the 288px a 320px phone
 * leaves, so it never pushes the page sideways.
 */
export const SpendingCorridorChart = memo(function SpendingCorridorChart({
  points,
  retirementAge,
  legalRetirementAge,
  hasFloor,
  hasCeiling,
  formatCurrency,
  formatCurrencyShort,
  title,
}: SpendingCorridorChartProps) {
  const t = useTranslations('withdrawalPlanner.corridor')
  const tSpending = useTranslations('spendingChart')
  const tAssets = useTranslations('assetsChart')
  const tTable = useTranslations('simulationChart.spendingTable')
  const tUi = useTranslations('ui')
  const format = useFormatter()
  const isMobile = usePhoneLayout()
  const frameRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [scaleMode, setScaleMode] = useState<ScaleMode>('focus')
  const [indexRange, setIndexRange] = useState<ChartIndexRange>({
    startIndex: 0,
    endIndex: Math.max(0, points.length - 1),
  })

  useEffect(() => {
    setIndexRange({ startIndex: 0, endIndex: Math.max(0, points.length - 1) })
  }, [points.length])

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return

    const measure = () => {
      const width = Math.floor(frame.clientWidth)
      const height = Math.floor(frame.clientHeight)
      setSize((current) =>
        current.width === width && current.height === height ? current : { width, height }
      )
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  const hue = fanHue.spending
  const floorColor = 'var(--ok)'
  const ceilingColor = 'var(--accent)'
  const safeRange = clampChartRange(indexRange, points.length)
  const visiblePoints = useMemo(
    () => sliceChartRange(points, safeRange),
    [points, safeRange.startIndex, safeRange.endIndex]
  )
  const isZoomed = safeRange.startIndex > 0 || safeRange.endIndex < points.length - 1
  // One series for the whole chart: the rule's rate where every age has it,
  // otherwise (an older result) the realised draw throughout — never a mix.
  const usesRuleRate = points.every((point) => point.ruleWithdrawalRate !== null)
  const chartData = useMemo(
    () =>
      points.map((point) => ({
        ...point,
        withdrawal_rate: usesRuleRate ? point.ruleWithdrawalRate : point.withdrawalRateMean,
      })),
    [points, usesRuleRate]
  )
  const rateDomainMax = useMemo(() => {
    const max = visiblePoints.reduce((acc, point) => Math.max(acc, plottedRate(point) ?? 0), 0)
    return max > 0 ? Math.min(1, niceCeil(max * 1.1)) : null
  }, [visiblePoints])
  const showRate = rateDomainMax !== null
  const showFunding = visiblePoints.some((point) => (point.fundedByIncome ?? 0) > 0)

  const domainMax = useMemo(() => {
    const max = visiblePoints.reduce(
      (acc, point) =>
        Math.max(
          acc,
          point.spending_p90,
          // A mean, so it can sit above P90 when a few paths spend a lot.
          point.fundedByIncome ?? 0,
          point.floor ?? 0,
          scaleMode === 'full' ? (point.ceiling ?? 0) : 0
        ),
      0
    )
    return max > 0 ? niceCeil(max * 1.08) : undefined
  }, [visiblePoints, scaleMode])

  const axisWidth = useMemo(() => {
    const top = domainMax ?? 0
    const samples = [top, top * 0.75, top * 0.5, top * 0.25, 0].map(formatCurrencyShort)
    return measureAxisWidth(samples, isMobile)
  }, [domainMax, formatCurrencyShort, isMobile])

  const legendItems = useMemo<LegendItem[]>(() => {
    const items: LegendItem[] = [
      { key: 'median', label: t('legend.median'), kind: 'line', color: hue.solid },
      { key: 'band', label: t('legend.band'), kind: 'band', color: withAlpha(hue.rgb, 0.2) },
    ]
    if (hasFloor)
      items.push({ key: 'floor', label: t('legend.floor'), kind: 'dash', color: floorColor })
    if (hasCeiling) {
      items.push({ key: 'ceiling', label: t('legend.ceiling'), kind: 'dash', color: ceilingColor })
    }
    if (showFunding) {
      items.push({
        key: 'income',
        label: t('legend.fromIncome'),
        kind: 'band',
        color: withAlpha(INCOME_RGB, 0.28),
      })
    }
    if (showRate) {
      items.push({
        key: 'rate',
        label: t(usesRuleRate ? 'legend.rate' : 'legend.meanRate'),
        kind: 'line',
        color: RATE_COLOR,
      })
    }
    return items
  }, [t, hue.solid, hue.rgb, hasFloor, hasCeiling, showFunding, showRate, usesRuleRate])

  const formatRateTick = (value: number) =>
    format.number(value, {
      style: 'percent',
      maximumFractionDigits: rateDomainMax !== null && rateDomainMax < 0.04 ? 1 : 0,
    })

  const formatRate = (value: number | null) =>
    value == null
      ? '—'
      : format.number(value, {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })

  const renderTooltip = ({
    active,
    payload,
    label,
  }: {
    active?: boolean
    payload?: ReadonlyArray<{ payload?: SpendingCorridorPoint }>
    label?: string | number
  }) => {
    if (!active || !payload?.length) return null
    const point = payload[0]?.payload
    if (!point) return null

    const rows: TooltipRow[] = [
      {
        key: 'p90',
        label: t('tooltip.p90'),
        value: formatCurrency(point.spending_p90),
        kind: 'band',
        color: withAlpha(hue.rgb, 0.2),
      },
      {
        key: 'p50',
        label: t('tooltip.median'),
        value: formatCurrency(point.spending_p50),
        kind: 'line',
        color: hue.solid,
        emphasis: true,
      },
      {
        key: 'p10',
        label: t('tooltip.p10'),
        value: formatCurrency(point.spending_p10),
        kind: 'band',
        color: withAlpha(hue.rgb, 0.2),
      },
    ]

    if (showFunding && point.fundedByIncome !== null && point.fundedByPortfolio !== null) {
      rows.push(
        {
          key: 'income',
          label: t('legend.fromIncome'),
          value: formatCurrency(point.fundedByIncome),
          kind: 'band',
          color: withAlpha(INCOME_RGB, 0.28),
          dividerAbove: true,
        },
        {
          key: 'portfolio',
          label: t('legend.fromPortfolio'),
          value: formatCurrency(point.fundedByPortfolio),
        }
      )
    }
    if (point.ceiling !== null) {
      rows.push({
        key: 'ceiling',
        label: t('tooltip.ceiling'),
        value: formatCurrency(point.ceiling),
        kind: 'dash',
        color: ceilingColor,
        dividerAbove: true,
      })
    }
    if (point.floor !== null) {
      rows.push({
        key: 'floor',
        label: t('tooltip.floor'),
        value: formatCurrency(point.floor),
        kind: 'dash',
        color: floorColor,
        dividerAbove: point.ceiling === null,
      })
    }
    // The rate the rule itself used; results booked before the engine recorded
    // it fall back to the realised gross draw, under its own label.
    rows.push(
      usesRuleRate
        ? {
            key: 'rate',
            label: tSpending('legend.ruleWithdrawalRate'),
            value: formatRate(point.ruleWithdrawalRate),
            kind: 'line',
            color: RATE_COLOR,
            dividerAbove: true,
          }
        : {
            key: 'rate',
            label: tSpending('legend.meanWithdrawalRate'),
            value: formatRate(point.withdrawalRateMean),
            kind: 'line',
            color: RATE_COLOR,
            dividerAbove: true,
          }
    )

    return <ChartTooltipCard title={t('tooltip.label', { age: label ?? '' })} rows={rows} />
  }

  const chartMargin = isMobile
    ? { top: 20, right: showRate ? 0 : 8, left: 0, bottom: 4 }
    : { top: 24, right: showRate ? 4 : 16, left: 4, bottom: 4 }
  const rateAxisWidth = showRate ? (isMobile ? 34 : 42) : 0
  const markerFontSize = isMobile ? 10 : 11
  const plotRight = size.width - chartMargin.right - rateAxisWidth
  // Recharts keeps the tooltip inside the plot area, so on a phone it must not
  // be wider than the plot or it spills off the right edge.
  const plotWidth = Math.max(0, plotRight - chartMargin.left - axisWidth)
  const canRender =
    size.width >= MIN_PLOT_WIDTH && size.height >= MIN_PLOT_HEIGHT && points.length > 0

  const showPensionMarker =
    legalRetirementAge > retirementAge && points.some((point) => point.age >= legalRetirementAge)

  const resetZoom = () => setIndexRange({ startIndex: 0, endIndex: Math.max(0, points.length - 1) })

  return (
    <div className="ws-withdrawal-chart" data-testid="spending-corridor-chart">
      <div className="ws-withdrawal-chart-toolbar">
        {title}
        <div className="ws-withdrawal-chart-controls">
          <div role="group" aria-label={tAssets('scale.label')} className="ws-withdrawal-segmented">
            {(['focus', 'full'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setScaleMode(mode)}
                aria-pressed={scaleMode === mode}
              >
                {tAssets(`scale.${mode}`)}
              </button>
            ))}
          </div>
          {isZoomed && (
            <button type="button" className="ws-withdrawal-quiet-button" onClick={resetZoom}>
              {tAssets('reset')}
            </button>
          )}
        </div>
      </div>
      <ChartLegend items={legendItems} className="ws-withdrawal-chart-legend" />
      {/* A group, not an image: the plot (arrow keys step through the ages)
          and the two zoom handles are keyboard stops, and an image role would
          hide them from assistive technology. */}
      <div
        ref={frameRef}
        className="ws-withdrawal-chart-frame"
        role="group"
        aria-label={t('aria', { retirementAge })}
      >
        {canRender && (
          <ComposedChart
            width={size.width}
            height={size.height}
            data={chartData}
            margin={chartMargin}
            aria-label={t('keyboardAria')}
          >
            <defs>
              <linearGradient id="corridorFan" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={hue.solid} stopOpacity={0.24} />
                <stop offset="100%" stopColor={hue.solid} stopOpacity={0.08} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={chartInk.grid} strokeWidth={1} />
            <XAxis
              dataKey="age"
              tick={axisTick(isMobile)}
              tickLine={false}
              tickMargin={8}
              minTickGap={isMobile ? 24 : 32}
              axisLine={{ stroke: chartInk.axisLine }}
            />
            <YAxis
              width={axisWidth}
              tick={axisTick(isMobile)}
              tickLine={false}
              tickMargin={6}
              axisLine={false}
              tickFormatter={formatCurrencyShort}
              domain={[0, domainMax ?? 'auto']}
              allowDataOverflow={domainMax != null}
            />
            {showRate && (
              <YAxis
                yAxisId={RATE_AXIS}
                orientation="right"
                width={rateAxisWidth}
                tick={{ ...axisTick(isMobile), fill: RATE_COLOR }}
                tickLine={false}
                tickMargin={6}
                axisLine={false}
                tickFormatter={formatRateTick}
                domain={[0, rateDomainMax]}
                allowDataOverflow
              />
            )}
            <Area
              type="monotone"
              dataKey="spending_band_lower"
              stackId="corridorBand"
              stroke="none"
              fill="transparent"
              activeDot={false}
              isAnimationActive={false}
              legendType="none"
            />
            <Area
              type="monotone"
              dataKey="spending_band_height"
              stackId="corridorBand"
              stroke="none"
              fill="url(#corridorFan)"
              activeDot={false}
              isAnimationActive={false}
              legendType="none"
            />
            {showFunding && (
              <Area
                type="monotone"
                dataKey="fundedByIncome"
                stroke={withAlpha(INCOME_RGB, 0.55)}
                strokeWidth={1}
                fill={withAlpha(INCOME_RGB, 0.18)}
                activeDot={false}
                connectNulls={false}
                isAnimationActive={false}
                legendType="none"
              />
            )}
            <Tooltip
              content={renderTooltip}
              cursor={{ stroke: chartInk.cursor, strokeWidth: 1, strokeDasharray: '3 3' }}
              wrapperStyle={{ maxWidth: plotWidth }}
            />
            <ReferenceLine
              x={retirementAge}
              stroke={chartInk.marker}
              strokeDasharray="4 4"
              label={
                <MarkerLabel
                  value={t('markers.retirement')}
                  row={0}
                  fontSize={markerFontSize}
                  plotRight={plotRight}
                />
              }
            />
            {showPensionMarker && (
              <ReferenceLine
                x={legalRetirementAge}
                stroke={chartInk.marker}
                strokeDasharray="4 4"
                label={
                  <MarkerLabel
                    value={t('markers.pension')}
                    row={1}
                    fontSize={markerFontSize}
                    plotRight={plotRight}
                  />
                }
              />
            )}
            <Line
              type="monotone"
              dataKey="spending_p50"
              stroke={hue.solid}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--ui-surface)', fill: hue.solid }}
              isAnimationActive={false}
            />
            {showRate && (
              <Line
                yAxisId={RATE_AXIS}
                type="monotone"
                dataKey="withdrawal_rate"
                stroke={RATE_COLOR}
                strokeWidth={1.5}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 2, stroke: 'var(--ui-surface)', fill: RATE_COLOR }}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
            {hasCeiling && (
              <Line
                type="monotone"
                dataKey="ceiling"
                stroke={ceilingColor}
                strokeWidth={1.75}
                strokeDasharray="2 5"
                dot={false}
                activeDot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
            {hasFloor && (
              <Line
                type="monotone"
                dataKey="floor"
                stroke={floorColor}
                strokeWidth={1.75}
                strokeDasharray="6 4"
                dot={false}
                activeDot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
            <Brush
              dataKey="age"
              {...brushChrome(isMobile)}
              startIndex={safeRange.startIndex}
              endIndex={safeRange.endIndex}
              onChange={(range) =>
                setIndexRange(
                  clampChartRange(
                    {
                      startIndex: range.startIndex ?? safeRange.startIndex,
                      endIndex: range.endIndex ?? safeRange.endIndex,
                    },
                    points.length
                  )
                )
              }
              tickFormatter={(value) => String(value)}
              ariaLabel={tAssets('aria.brush', {
                startAge: points[safeRange.startIndex]?.age ?? '',
                endAge: points[safeRange.endIndex]?.age ?? '',
              })}
            />
          </ComposedChart>
        )}
      </div>
      {!hasFloor && <p className="ws-withdrawal-caption">{t('noFloorHint')}</p>}
      <p className="ws-withdrawal-caption">{tSpending('legend.note')}</p>
      <details className="ws-withdrawal-disclosure">
        <summary>{tTable('toggle')}</summary>
        <div className="ws-withdrawal-table-scroll">
          <table className="ds-table ws-withdrawal-data-table">
            <thead>
              <tr>
                <th scope="col">{tUi('age')}</th>
                <th scope="col" className="ds-num">
                  P10
                </th>
                <th scope="col" className="ds-num">
                  P50
                </th>
                <th scope="col" className="ds-num">
                  P90
                </th>
                {hasFloor && (
                  <th scope="col" className="ds-num">
                    {t('legend.floor')}
                  </th>
                )}
                {hasCeiling && (
                  <th scope="col" className="ds-num">
                    {t('legend.ceiling')}
                  </th>
                )}
                {showFunding && (
                  <>
                    <th scope="col" className="ds-num">
                      {t('legend.fromIncome')}
                    </th>
                    <th scope="col" className="ds-num">
                      {t('legend.fromPortfolio')}
                    </th>
                  </>
                )}
                {showRate && (
                  <th scope="col" className="ds-num">
                    {tSpending(
                      usesRuleRate ? 'legend.ruleWithdrawalRate' : 'legend.meanWithdrawalRate'
                    )}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {visiblePoints.map((point) => (
                <tr key={point.age}>
                  <th scope="row">{point.age}</th>
                  <td className="ds-num">{formatCurrency(point.spending_p10)}</td>
                  <td className="ds-num ws-withdrawal-strong">
                    {formatCurrency(point.spending_p50)}
                  </td>
                  <td className="ds-num">{formatCurrency(point.spending_p90)}</td>
                  {hasFloor && (
                    <td className="ds-num">
                      {point.floor == null ? '—' : formatCurrency(point.floor)}
                    </td>
                  )}
                  {hasCeiling && (
                    <td className="ds-num">
                      {point.ceiling == null ? '—' : formatCurrency(point.ceiling)}
                    </td>
                  )}
                  {showFunding && (
                    <>
                      <td className="ds-num">
                        {point.fundedByIncome == null ? '—' : formatCurrency(point.fundedByIncome)}
                      </td>
                      <td className="ds-num">
                        {point.fundedByPortfolio == null
                          ? '—'
                          : formatCurrency(point.fundedByPortfolio)}
                      </td>
                    </>
                  )}
                  {showRate && (
                    <td className="ds-num">
                      {formatRate(
                        usesRuleRate ? point.ruleWithdrawalRate : point.withdrawalRateMean
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
})

/**
 * Label for a vertical age marker. It sits inside the plot, below the top
 * y-axis tick, beside its line (flipped to the left near the right edge),
 * and each marker gets its own row, so two close markers never overlap each
 * other or the axis labels. A halo in the surface colour keeps it legible over
 * the band and lines.
 */
function MarkerLabel({
  value,
  row,
  fontSize,
  plotRight,
  viewBox,
}: {
  value: string
  row: number
  fontSize: number
  plotRight: number
  viewBox?: { x?: number; y?: number }
}) {
  const lineX = viewBox?.x ?? 0
  const top = viewBox?.y ?? 0
  // Rough semibold-text width; only used to decide which side of the line to use.
  const estimatedWidth = value.length * fontSize * 0.6
  const flip = lineX + 4 + estimatedWidth > plotRight
  return (
    <text
      x={flip ? lineX - 4 : lineX + 4}
      y={top + fontSize + 8 + row * (fontSize + 6)}
      textAnchor={flip ? 'end' : 'start'}
      fill={chartInk.tick}
      fontSize={fontSize}
      fontWeight={600}
      stroke="var(--ui-surface)"
      strokeWidth={3}
      strokeLinejoin="round"
      paintOrder="stroke"
      data-testid="corridor-marker-label"
    >
      {value}
    </text>
  )
}
