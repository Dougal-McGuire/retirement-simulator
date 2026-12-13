'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { mainPension } from '@/lib/insights/ledger'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import { FanAgePicker, FanPlot } from '@/components/simulation-compact/FanTimeline'
import { buildFanGeometry, FAN_H, FAN_W } from '@/components/simulation-compact/fanGeometry'

/** Explore the same paths as the preview. The selection stays local to setup. */
export function WizardProjection({
  results,
  series,
  basis,
}: {
  results: SimulationResults
  series: SimulationResults['assetPercentiles']
  basis: string
}) {
  const year = useTranslations('workspace.year')
  const chart = useTranslations('simulationCompact.chart')
  const money = useMoney()
  const [picked, setPicked] = useState<number | null>(null)
  const { ages, params } = results
  const { p10, p50, p90 } = series
  const geometry = useMemo(() => buildFanGeometry(ages, [p90]), [ages, p90])
  const reader = useYearCursor(ages, picked, params.retirementAge, setPicked)
  if (ages.length < 2) return null
  const { age, index } = reader
  const median = money.full(p50[index])
  const low = money.full(p10[index])
  const high = money.full(p90[index])
  const retirementX = geometry.ageX(params.retirementAge)
  return (
    <div className="setup-projection" data-testid="wizard-assets-chart">
      <div className="setup-chart-key">
        <strong>{chart('title')}</strong>
        <span>{year('median')}</span>
        <span>{chart('bandOuter')}</span>
      </div>
      <FanPlot
        reader={reader}
        tableOpen={false}
        label={year('slider')}
        valueText={`${year('value', { age, median, low, high, count: 8 })} · ${basis}`}
        geometry={geometry}
        dots={[{ value: p50[reader.cursor] }]}
        details={(i) => (
          <div className="ws-year-values">
            <strong>
              {year('age', { age: ages[i] })} · {year('median')}
            </strong>
            <div>{money.full(p50[i])}</div>
            <div>
              {money.compact(p10[i])} – {money.compact(p90[i])}
            </div>
          </div>
        )}
      >
        <svg viewBox={`0 0 ${FAN_W} ${FAN_H}`} preserveAspectRatio="none" aria-hidden="true">
          {geometry.gridLines.map(({ value, y }) => (
            <line
              key={value}
              x1={0}
              x2={FAN_W}
              y1={y}
              y2={y}
              stroke="var(--ui-border)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={geometry.band(p10, p90)} fill="var(--viz-1)" opacity={0.19} />
          <line
            x1={retirementX}
            x2={retirementX}
            y1={0}
            y2={FAN_H}
            stroke="var(--viz-1)"
            strokeOpacity={0.6}
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={geometry.line(p50)}
            stroke="var(--viz-1)"
            fill="none"
            strokeWidth={2.25}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {geometry.gridLines.map(({ value, y, topPct }) => (
          <span
            key={value}
            className="ws-chart-ylabel"
            data-top={y < FAN_H * 0.1}
            style={{ top: topPct }}
          >
            {money.axis(value)}
          </span>
        ))}
      </FanPlot>
      <div className="setup-year-reader">
        <FanAgePicker reader={reader} pensionAge={mainPension(params)?.startAge} />
        <div aria-live="polite">
          <span>{year('median')}</span>
          <strong>{median}</strong>
        </div>
      </div>
      <div className="setup-year-range">
        <span>{year('range', { count: 8 })}</span>
        <span>
          {money.compact(p10[index])} – {money.compact(p90[index])}
        </span>
      </div>
    </div>
  )
}
