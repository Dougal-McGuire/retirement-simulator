'use client'

import { memo, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import {
  buildFanGeometry,
  comparisonAges,
  FAN_H,
  FAN_W,
  sliceByAge,
  type FanGeometry,
} from './fanGeometry'
import { useComparisonChoice, useComparisonRange } from './useComparisonChoice'
import { FanToolbar } from './FanToolbar'
import { ChartViewport } from '@/components/workspace/ChartViewport'
import { SegmentedRadio } from '@/components/ui/segmented-radio'
import { differencesByAge } from '@/components/workspace/differencesByAge'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import { ageOption } from '@/components/workspace/YearStepper'
import { calendarAt, ComparisonYear } from './ComparisonYear'
import { FanAgePicker, FanPlot } from './FanTimeline'
import type { ComparisonSpending } from './comparisonSpending'
import { CompareSpending } from './CompareSpending'
import { YearTable } from './FanYearTable'

export interface CompareFanSeries {
  id: string
  name: string
  ages: number[]
  p20: number[]
  p50: number[]
  p80: number[]
  retirementAge: number
  spending: ComparisonSpending
  color: string
  base?: boolean
}

interface ComparisonLine extends CompareFanSeries {
  median: Map<number, number>
  delta: Map<number, number>
  plotAges: number[]
  values: number[]
}

// Subtract the same whole euros readers see in the two columns. An age
// outside the reference plan gets no point and no fabricated zero.
function comparisonLine(
  entry: CompareFanSeries,
  base: CompareFanSeries,
  difference: boolean
): ComparisonLine {
  const { ages, p50 } = entry
  const median = new Map(ages.map((age, i) => [age, p50[i]]))
  const delta = new Map<number, number>()
  differencesByAge(ages, p50, base.ages, base.p50).amounts.forEach((value, i) => {
    if (value !== null) delta.set(ages[i], value)
  })
  return {
    ...entry,
    median,
    delta,
    plotAges: difference ? [...delta.keys()] : ages,
    values: difference ? [...delta.values()] : p50,
  }
}

interface CompareFanChartProps {
  loading: boolean
  series: CompareFanSeries[]
  displayReal: boolean
}

const lineStyle = (index: number) => (index === 0 ? 'solid' : index === 1 ? 'dashed' : 'dotted')

/** The comparison has its own cursor. Looking at another plan must never
 * move the year selected in the working plan and its ledger. */
export function CompareFanChart({ loading, series, displayReal }: CompareFanChartProps) {
  const t = useTranslations('simulationCompact.compare')
  const tt = useTranslations('simulationCompact.chart')
  const year = useTranslations('workspace.year')
  const money = useMoney()
  const [picked, setPicked] = useComparisonChoice('picked')
  const [scale, setScale] = useComparisonChoice('scale')
  const [table, setTable] = useComparisonChoice('table')
  const [showDifference, setDifference] = useComparisonChoice('difference')
  const difference = showDifference && series.length > 1
  const base = series.find((entry) => entry.base) ?? series[0]
  const retirementAge = base?.retirementAge ?? 0
  const timeline = useMemo(() => comparisonAges(series.map(({ ages }) => ages)), [series])
  const range = useComparisonRange(timeline, retirementAge, picked, setPicked, loading)
  const { start, end } = range
  const ages = useMemo(() => timeline.slice(start, end + 1), [timeline, start, end])
  const lines = useMemo(
    () => (base ? series.map((entry) => comparisonLine(entry, base, difference)) : []),
    [base, series, difference]
  )
  const geometry = useMemo(() => {
    const visible = lines.map((line) =>
      sliceByAge(
        line.plotAges,
        !difference && scale === 'full' ? line.p80 : line.values,
        ages[0],
        ages[ages.length - 1]
      )
    )
    return buildFanGeometry(ages, visible, { difference })
  }, [ages, lines, difference, scale])
  const reader = useYearCursor(ages, range.picked, retirementAge, setPicked)
  if (!base || !ages.length) return null

  const { age } = reader
  // The axis is age. A shared date would be misleading if the plans
  // have different ages today, including after zooming the chart.
  const mixed = lines.some((line) => line.ages[0] !== base.ages[0])
  const currentAge = mixed ? undefined : base.ages[0]
  const compared = difference
    ? lines
        .filter((line) => !line.base)
        .flatMap((line) => sliceByAge(line.plotAges, line.values, ages[0], ages[ages.length - 1]))
    : []
  const scope = difference
    ? !compared.length
      ? t('noDifferenceAges')
      : compared.every((n) => n === 0)
        ? t('sameMedians')
        : t('zeroLine', { name: base.name })
    : null
  const label = t(difference ? 'differenceLabel' : 'chartLabel')
  const amountText = (line: ComparisonLine, at: number) => {
    const value = (difference ? line.delta : line.median).get(at)
    if (value === undefined) return null
    if (!difference) return money.full(value)
    return line.base ? t('reference') : money.signed(value)
  }
  const valueText = [
    ageOption(year('age', { age }), age, currentAge),
    ...lines.map((line) => {
      const amount = amountText(line, age)
      if (amount === null) return line.name + ', ' + t(difference ? 'outsidePair' : 'outside')
      const name = mixed ? ageOption(line.name, age, line.ages[0]) : line.name
      return name + ', ' + amount
    }),
  ].join('. ')
  const dots = lines.flatMap(({ median, delta, color }) => {
    const amount = (difference ? delta : median).get(ages[reader.cursor])
    return amount === undefined ? [] : [{ value: amount, color }]
  })
  const details = (index: number) => (
    <div className="ws-year-values">
      <strong>
        {ageOption(year('age', { age: ages[index] }), ages[index], currentAge)} ·{' '}
        {difference ? t('difference') : year('median')}
      </strong>
      <dl>
        {lines.map((line) => {
          const value = amountText(line, ages[index])
          return (
            <div key={line.id}>
              <dt>
                {line.name}
                {mixed && value !== null && (
                  <ComparisonYear year={calendarAt(line.ages, ages[index])} />
                )}
              </dt>
              <dd>{value ?? '—'}</dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
  const differentPeriods = lines.some(
    (line) => line.ages[0] !== timeline[0] || line.ages.at(-1) !== timeline.at(-1)
  )

  return (
    <>
      <div className="compare-chart">
        <ChartViewport title={tt('title')}>
          <div
            className="ws-fan compare-fan"
            data-difference={difference || undefined}
            data-testid="compare-fan-chart"
          >
            <FanToolbar
              id="compare-assets-title"
              displayReal={displayReal}
              range={range}
              ages={timeline}
              retirementAge={retirementAge}
              tableOpen={table}
              toggleTable={() => setTable((open) => !open)}
              hideScale={difference}
              scaleMode={scale}
              setScaleMode={setScale}
            >
              {lines.length > 1 ? (
                <SegmentedRadio
                  ariaLabel={t('assetMeasure')}
                  className="compare-choice"
                  testId="compare-asset-mode"
                  value={difference}
                  onChange={setDifference}
                  options={[
                    { value: false, label: table ? year('median') : t('bandShort') },
                    { value: true, label: t('difference') },
                  ]}
                />
              ) : (
                <span className="ws-fan-legend">{table ? t('tableMedian') : t('chartBand')}</span>
              )}
            </FanToolbar>
            {difference && (
              <p id="compare-reference" className="compare-reference">
                {scope}
              </p>
            )}
            <FanPlot
              reader={reader}
              label={label}
              descriptionId={difference ? 'compare-reference' : undefined}
              valueText={valueText}
              tableOpen={table}
              geometry={geometry}
              dots={dots}
              details={details}
            >
              <ComparePaths difference={difference} lines={lines} geometry={geometry} ages={ages} />
            </FanPlot>
            <CompareYearTable
              difference={difference}
              mixed={mixed}
              ages={ages}
              lines={lines}
              active={table ? reader.index : null}
              onSelect={setPicked}
            />
            <div className="compare-reader">
              <div className="compare-reader-head">
                <FanAgePicker reader={reader} currentAge={currentAge} />
                <span>{tt('medianShort')}</span>
                {lines.length > 1 && <span>{t('difference')}</span>}
              </div>
              <dl aria-live="polite" aria-atomic="true">
                {lines.map((line, i) => {
                  const amount = line.median.get(age)
                  const delta = line.delta.get(age)
                  return (
                    <div key={line.id}>
                      <dt>
                        <span
                          className="compare-line"
                          style={{ borderColor: line.color, borderTopStyle: lineStyle(i) }}
                          aria-hidden="true"
                        />
                        <span>
                          {line.name}
                          {mixed && <ComparisonYear year={calendarAt(line.ages, age)} />}
                        </span>
                      </dt>
                      <dd
                        data-testid="compare-year-amount"
                        title={amount === undefined ? t('outside') : undefined}
                      >
                        {amount === undefined ? '—' : money.full(amount)}
                      </dd>
                      {lines.length > 1 && (
                        <dd>
                          {line.base
                            ? t('reference')
                            : delta === undefined
                              ? '—'
                              : money.signed(delta)}
                        </dd>
                      )}
                    </div>
                  )
                })}
              </dl>
              {differentPeriods && (
                <p className="ws-footnote">{t(mixed ? 'differentDates' : 'missingYears')}</p>
              )}
            </div>
          </div>
        </ChartViewport>
      </div>
      {lines.length > 1 && (
        <CompareSpending
          currentAge={currentAge}
          plans={lines}
          age={age}
          first={ages[0]}
          last={ages[ages.length - 1]}
          real={displayReal}
          onPick={setPicked}
        />
      )}
    </>
  )
}

interface WindowProps {
  difference: boolean
  lines: ComparisonLine[]
  ages: number[]
}

/** Both edges of each band and its median use the same age coordinates.
 * Restricting the series by array index misaligns plans of different lengths. */
const ComparePaths = memo(function ComparePaths({
  difference,
  lines,
  geometry,
  ages,
}: WindowProps & { geometry: FanGeometry }) {
  const first = ages[0]
  const last = ages[ages.length - 1]
  return (
    <>
      <svg viewBox={`0 0 ${FAN_W} ${FAN_H}`} preserveAspectRatio="none" aria-hidden="true">
        {geometry.gridLines.map((grid) => (
          <line
            key={grid.value}
            x1={0}
            x2={FAN_W}
            y1={grid.y}
            y2={grid.y}
            stroke="var(--gray-200)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {lines.map((line) =>
          !difference || !line.base ? (
            <path
              key={line.id}
              d={
                difference
                  ? geometry.bandByAge(
                      line.plotAges,
                      line.values.map(() => 0),
                      line.values
                    )
                  : geometry.bandByAge(line.ages, line.p20, line.p80)
              }
              fill={line.color}
              opacity={line.base ? 0.18 : 0.1}
            />
          ) : null
        )}
        {lines.map((line, index) => {
          const path = geometry.lineByAge(line.plotAges, line.values)
          const single = !path && line.plotAges.find((age) => age >= first && age <= last)
          return (
            <g key={line.id}>
              {!difference && line.retirementAge > first && line.retirementAge < last && (
                <line
                  x1={geometry.ageX(line.retirementAge)}
                  x2={geometry.ageX(line.retirementAge)}
                  y1={0}
                  y2={FAN_H}
                  stroke={line.color}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={line.base ? 0.55 : 0.4}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {single ? (
                <rect
                  x={geometry.ageX(single) - 5}
                  y={geometry.y((difference ? line.delta : line.median).get(single)!) - 3}
                  width={10}
                  height={6}
                  fill={line.color}
                />
              ) : (
                <path
                  d={path}
                  fill="none"
                  stroke={line.color}
                  strokeWidth={difference && line.base ? 1.5 : 2.25}
                  strokeDasharray={line.base ? undefined : index === 1 ? '8 4' : '2 4'}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          )
        })}
      </svg>
    </>
  )
})

const CompareYearTable = memo(function CompareYearTable({
  difference,
  lines,
  ages,
  mixed,
  active,
  onSelect,
}: WindowProps & { mixed: boolean; active: number | null; onSelect: (year: number) => void }) {
  const t = useTranslations('simulationCompact.compare')
  const money = useMoney()
  return (
    <YearTable
      testId="compare-year-table"
      caption={t(difference ? 'differenceLabel' : 'chartLabel')}
      ages={ages}
      active={active}
      onSelect={onSelect}
      headers={lines.map(({ id, name }) => (
        <th key={id} scope="col" className="ds-num">
          {name}
        </th>
      ))}
    >
      {(age) =>
        lines.map(({ id, median, delta, base, ages: lineAges }) => {
          const value = (difference ? delta : median).get(age)
          return (
            <td key={id} className={base ? 'ds-num ws-chart-table-strong' : 'ds-num'}>
              {value === undefined
                ? '—'
                : difference
                  ? base
                    ? t('reference')
                    : money.signed(value)
                  : money.full(value)}
              {mixed && active !== null && value !== undefined && (
                <ComparisonYear year={calendarAt(lineAges, age)} />
              )}
            </td>
          )
        })
      }
    </YearTable>
  )
})
