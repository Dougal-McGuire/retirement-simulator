import { useFormatter, useTranslations } from 'next-intl'
import type { SpendingCorridorPoint } from '@/lib/simulation/spendingCorridor'
import { useMoney } from '@/lib/hooks/useMoney'
import type { YearCursor } from '@/components/workspace/useYearCursor'
import { YearColumns } from '@/components/workspace/YearStepper'
import { valuePosition, yearPosition, type CorridorPlot, type CorridorRate } from './corridorPlot'
import { CorridorReadings, type CorridorColumn } from './CorridorReadings'

const ticks = [0, 0.25, 0.5, 0.75, 1]

function Axis({
  format,
  max,
  rate = false,
}: {
  format: (value: number) => string
  max: number
  rate?: boolean
}) {
  return (
    <div className="ws-corridor-axis" data-rate={rate || undefined} aria-hidden="true">
      {ticks.map((tick) => (
        <span data-corridor-tick="" key={tick}>
          {format((1 - tick) * max)}
        </span>
      ))}
    </div>
  )
}

interface Props {
  points: SpendingCorridorPoint[]
  plot: CorridorPlot
  rate: CorridorRate
  pensionAge?: number
  reader: YearCursor
  columns: CorridorColumn[]
}

/** The two scales have their own intrinsic widths. All the paths and the
 * pointer hit area share the exact same edges at every viewport width. */
export function CorridorGraph({ points, plot, rate, pensionAge, reader, columns }: Props) {
  const money = useMoney()
  const t = useTranslations('withdrawalPlanner.corridor')
  const chart = useTranslations('simulationCompact.chart')
  const format = useFormatter()
  const { ages, age, retirementAge, cursor, index, preview, last, events } = reader
  const point = points[index]
  const hover = preview === null ? null : points[preview]
  const left = (i: number) => `${yearPosition(i, points.length)}%`
  const top = (value: number, max = plot.moneyMax) => `${valuePosition(value, max)}%`
  const atCursor = points[cursor]
  const rateValue = atCursor[rate]
  const accessible = t('reader.description', {
    age,
    low: money.full(point.spending_p10),
    median: money.full(point.spending_p50),
    high: money.full(point.spending_p90),
    rate: point[rate] == null ? '—' : money.percent(point[rate], 1),
  })
  const pension =
    pensionAge !== undefined && pensionAge > retirementAge ? ages.indexOf(pensionAge) : -1
  const start = ages.indexOf(retirementAge)
  const stacked = start >= 0 && pension >= 0
  const formatRate = (value: number) =>
    format.number(value, {
      style: 'percent',
      maximumFractionDigits: plot.rateMax !== null && plot.rateMax < 0.004 ? 3 : 2,
    })

  return (
    <div
      className="ws-withdrawal-chart-frame ws-corridor-frame"
      data-stacked={stacked || undefined}
    >
      <Axis format={money.axis} max={plot.moneyMax} />
      <div
        className="ws-corridor-plot"
        data-testid="corridor-plot"
        {...(last > 0
          ? {
              role: 'slider',
              tabIndex: 0,
              'aria-label': t('keyboardAria'),
              'aria-valuemin': ages[0],
              'aria-valuemax': ages[last],
              'aria-valuenow': age,
              'aria-valuetext': accessible,
              ...events,
            }
          : { role: 'img', 'aria-label': accessible })}
      >
        {ticks.map((tick) => (
          <span
            key={tick}
            aria-hidden="true"
            className="ws-corridor-grid"
            style={{ top: `${tick * 100}%` }}
          />
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          {plot.income && (
            <path d={plot.income} className="ws-corridor-fill" data-series="income" />
          )}
          <path d={plot.band} className="ws-corridor-fill" data-series="band" />
          {(['floor', 'ceiling', 'rate', 'median'] as const).map(
            (key) =>
              plot[key] && (
                <path
                  key={key}
                  d={plot[key]}
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                  data-series={key}
                />
              )
          )}
        </svg>
        {last === 0 && (
          <span
            className="ws-corridor-single"
            aria-hidden="true"
            style={{
              top: top(point.spending_p90),
              bottom: top(plot.moneyMax - point.spending_p10),
            }}
          />
        )}
        {[start, pension].map((i, n) =>
          i < 0 ? null : (
            <span
              key={i}
              className="ws-corridor-marker"
              style={{ left: left(i) }}
              aria-hidden="true"
            >
              <span
                data-testid="corridor-marker-label"
                data-target-age={ages[i]}
                data-pension={n === 1 || undefined}
                data-end={yearPosition(i, ages.length) >= 50 || undefined}
              >
                {chart(n === 0 ? 'retirementMarker' : 'pensionMarker', { age: ages[i] })}
              </span>
            </span>
          )
        )}
        {cursor !== index && (
          <span className="ws-corridor-pinned" aria-hidden="true" style={{ left: left(index) }} />
        )}
        <span aria-hidden="true" className="ws-corridor-cursor" style={{ left: left(cursor) }}>
          <span data-series="median" style={{ top: top(atCursor.spending_p50) }} />
          {plot.rateMax !== null && rateValue !== null && (
            <span data-series="rate" style={{ top: top(rateValue, plot.rateMax) }} />
          )}
        </span>
        <YearColumns reader={reader} points />
        {hover && (
          <div
            role="tooltip"
            className="ws-corridor-preview"
            data-side={cursor > last / 2 ? 'left' : 'right'}
          >
            <strong>{t('tooltip.label', { age: hover.age })}</strong>
            <CorridorReadings columns={columns} point={hover} preview />
          </div>
        )}
      </div>
      {plot.rateMax !== null && <Axis rate format={formatRate} max={plot.rateMax} />}
    </div>
  )
}
