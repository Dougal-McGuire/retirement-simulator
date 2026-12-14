'use client'

import { memo, useMemo, useState } from 'react'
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
import { useFanRange } from './FanRange'
import { FanToolbar, type ScaleMode } from './FanToolbar'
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
}

interface CompareFanChartProps {
  series: CompareFanSeries[]
  displayReal: boolean
}

const lineStyle = (index: number) => (index === 0 ? 'solid' : index === 1 ? 'dashed' : 'dotted')

/** The comparison has its own cursor. Looking at another plan must never
 * move the year selected in the working plan and its ledger. */
export function CompareFanChart({ series, displayReal }: CompareFanChartProps) {
  const t = useTranslations('simulationCompact.compare')
  const tt = useTranslations('simulationCompact.chart')
  const year = useTranslations('workspace.year')
  const money = useMoney()
  const [picked, setPicked] = useState<number | null>(null)
  const [scale, setScale] = useState<ScaleMode>('full')
  const [table, setTable] = useState(false)
  const base = series.find((entry) => entry.base) ?? series[0]
  const retirementAge = base?.retirementAge ?? 0
  const timeline = useMemo(() => comparisonAges(series.map(({ ages }) => ages)), [series])
  const range = useFanRange(timeline, retirementAge, picked, setPicked)
  const { start, end } = range
  const ages = useMemo(() => timeline.slice(start, end + 1), [timeline, start, end])
  const lines = useMemo<ComparisonLine[]>(
    () =>
      series.map((entry) => ({
        ...entry,
        median: new Map(entry.ages.map((age, index) => [age, entry.p50[index]])),
      })),
    [series]
  )
  const geometry = useMemo(() => {
    const visible = lines.map((line) =>
      sliceByAge(line.ages, scale === 'full' ? line.p80 : line.p50, ages[0], ages[ages.length - 1])
    )
    return buildFanGeometry(ages, visible)
  }, [ages, lines, scale])
  const reader = useYearCursor(ages, range.picked, retirementAge, setPicked)
  if (!base || !ages.length) return null

  const { age } = reader
  // The axis is age. A shared date would be misleading if the plans
  // have different ages today, including after zooming the chart.
  const mixed = lines.some((line) => line.ages[0] !== base.ages[0])
  const currentAge = mixed ? undefined : base.ages[0]
  const reference = lines.find((line) => line.id === base.id)?.median.get(age)
  const valueText = [
    ageOption(year('age', { age }), age, currentAge),
    ...lines.map((line) => {
      const amount = line.median.get(age)
      if (amount === undefined) return line.name + ', ' + t('outside')
      const name = mixed ? ageOption(line.name, age, line.ages[0]) : line.name
      return name + ', ' + money.full(amount)
    }),
  ].join('. ')
  const dots = lines.flatMap(({ median, color }) => {
    const amount = median.get(ages[reader.cursor])
    return amount === undefined ? [] : [{ value: amount, color }]
  })
  const details = (index: number) => (
    <div className="ws-year-values">
      <strong>
        {ageOption(year('age', { age: ages[index] }), ages[index], currentAge)} · {year('median')}
      </strong>
      <dl>
        {lines.map(({ id, name, median, ages: lineAges }) => {
          const value = median.get(ages[index])
          return (
            <div key={id}>
              <dt>
                {name}
                {mixed && <ComparisonYear year={calendarAt(lineAges, ages[index])} />}
              </dt>
              <dd>{value === undefined ? '—' : money.full(value)}</dd>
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
        <div className="ws-fan compare-fan" data-testid="compare-fan-chart">
          <FanToolbar
            id="compare-assets-title"
            displayReal={displayReal}
            range={range}
            ages={timeline}
            retirementAge={retirementAge}
            tableOpen={table}
            toggleTable={() => setTable((open) => !open)}
            scaleMode={scale}
            setScaleMode={setScale}
          >
            <span className="ws-fan-legend">{table ? t('tableMedian') : t('chartBand')}</span>
          </FanToolbar>
          <FanPlot
            reader={reader}
            label={t('chartLabel')}
            valueText={valueText}
            tableOpen={table}
            geometry={geometry}
            dots={dots}
            details={details}
          >
            <ComparePaths lines={lines} geometry={geometry} ages={ages} />
          </FanPlot>
          <CompareYearTable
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
                const delta =
                  reference !== undefined && amount !== undefined ? amount - reference : null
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
                        {line.base ? t('reference') : delta === null ? '—' : money.signed(delta)}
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
  lines: ComparisonLine[]
  ages: number[]
}

/** Both edges of each band and its median use the same age coordinates.
 * Restricting the series by array index misaligns plans of different lengths. */
const ComparePaths = memo(function ComparePaths({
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
        {lines.map((line) => (
          <path
            key={line.id}
            d={geometry.bandByAge(line.ages, line.p20, line.p80)}
            fill={line.color}
            opacity={line.base ? 0.18 : 0.1}
          />
        ))}
        {lines.map((line, index) => {
          const path = geometry.lineByAge(line.ages, line.p50)
          const single = !path && line.ages.find((age) => age >= first && age <= last)
          return (
            <g key={line.id}>
              {line.retirementAge > first && line.retirementAge < last && (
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
                  y={geometry.y(line.median.get(single)!) - 3}
                  width={10}
                  height={6}
                  fill={line.color}
                />
              ) : (
                <path
                  d={path}
                  fill="none"
                  stroke={line.color}
                  strokeWidth={2.25}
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
      caption={t('chartLabel')}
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
        lines.map(({ id, median, base, ages: lineAges }) => {
          const value = median.get(age)
          return (
            <td key={id} className={base ? 'ds-num ws-chart-table-strong' : 'ds-num'}>
              {value === undefined ? '—' : money.full(value)}
              {mixed && active !== null && <ComparisonYear year={calendarAt(lineAges, age)} />}
            </td>
          )
        })
      }
    </YearTable>
  )
})
