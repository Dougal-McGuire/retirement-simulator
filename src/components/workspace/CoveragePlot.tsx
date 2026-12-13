'use client'

import { useLocale, useTranslations } from 'next-intl'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import type { Coverage } from './coverage'
import type { YearCursor } from './useYearCursor'
import { YearColumns } from './YearStepper'

/** Each point is the total through that age. Preserve the step between
 * successive years and never extend a saved series outside its own span. */
export function CoveragePlot({
  current,
  saved,
  reader,
}: {
  current: Coverage
  saved: Coverage | null
  reader: YearCursor
}) {
  const locale = useLocale()
  const t = useTranslations('workspace.coverage')
  const { ages, age, index, cursor, last, preview } = reader
  const from = ages[0]
  const overlap = saved?.rows.filter((row) => row.age >= from && row.age <= ages[last]) ?? []
  const minimum = Math.min(current.rows[last].rate, overlap.at(-1)?.rate ?? 100)
  const floor = minimum >= 90 ? 90 : minimum >= 80 ? 80 : minimum >= 50 ? 50 : 0
  const ticks = Array.from({ length: 3 }, (_, i) => 100 - (i * (100 - floor)) / 2)
  const x = (value: number) => ((value - from) * 100) / last
  const y = (rate: number) => ((100 - rate) * 100) / (100 - floor)
  const line = (rows: Coverage['rows']) =>
    rows
      .map(({ age, rate }, i) => (i === 0 ? `M${x(age)} ${y(rate)}` : `H${x(age)}V${y(rate)}`))
      .join(' ')
  const path = line(current.rows)
  const percent = (n: number) => formatSimulationRate(n, locale)
  const describe = (i: number) => {
    const row = current.rows[i]
    return t('reading', {
      age: row.age,
      count: row.covered,
      paths: current.paths,
      rate: percent(row.rate),
    })
  }
  return (
    <div className="coverage-series">
      <div
        role="slider"
        tabIndex={0}
        className="ws-chart-plot coverage-plot"
        data-testid="coverage-plot"
        aria-label={t('chart')}
        aria-valuemin={from}
        aria-valuemax={ages[last]}
        aria-valuenow={age}
        aria-valuetext={describe(index)}
        {...reader.events}
      >
        {ticks.map((tick) => (
          <span
            key={tick}
            aria-hidden="true"
            className="coverage-guide"
            style={{ top: `${y(tick)}%` }}
          >
            <span>{percent(tick)}</span>
          </span>
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path className="coverage-area" d={`${path} V100 H0 Z`} />
          <path className="coverage-line" vectorEffect="non-scaling-stroke" d={path} fill="none" />
          {overlap.length > 0 && (
            <path
              className="coverage-baseline"
              data-testid="coverage-saved-line"
              d={line(overlap)}
              vectorEffect="non-scaling-stroke"
              fill="none"
            />
          )}
        </svg>
        {overlap.length === 1 && (
          <span
            className="coverage-single"
            aria-hidden="true"
            style={{ left: `${x(overlap[0].age)}%`, top: `${y(overlap[0].rate)}%` }}
          />
        )}
        <YearColumns reader={reader} points>
          {(i) =>
            i === cursor || i === index ? (
              <span className="coverage-mark" style={{ top: `${y(current.rows[i].rate)}%` }} />
            ) : null
          }
        </YearColumns>
        {preview !== null && (
          <span
            aria-hidden="true"
            className="coverage-preview"
            style={cursor < last / 2 ? { right: 4 } : { left: 4 }}
          >
            {describe(cursor)}
          </span>
        )}
      </div>
    </div>
  )
}
