'use client'

import type { ReactNode } from 'react'
import type { YearCursor } from '@/components/workspace/useYearCursor'
import { useTranslations } from 'next-intl'
import { ChevronDown } from 'lucide-react'
import { YearStepper } from '@/components/workspace/YearStepper'
import { FAN_H, type FanGeometry } from './fanGeometry'

interface FanPlotProps {
  reader: YearCursor
  tableOpen: boolean
  label: string
  valueText: string
  descriptionId?: string
  disabled?: boolean
  height?: number
  geometry: FanGeometry
  dots: { value: number; color?: string }[]
  details: (index: number) => ReactNode
  children: ReactNode
}

export function FanPlot({
  reader,
  tableOpen,
  label,
  valueText,
  descriptionId,
  disabled,
  height,
  geometry,
  dots,
  details,
  children,
}: FanPlotProps) {
  const { ages, age, cursor, preview, events, last } = reader
  return (
    <>
      <div
        className="ws-chart-plot"
        hidden={tableOpen}
        style={height ? { height } : undefined}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-describedby={descriptionId}
        aria-label={label}
        aria-valuemin={ages[0]}
        aria-valuemax={ages[last]}
        aria-valuenow={age}
        aria-valuetext={valueText}
        {...events}
      >
        {children}
        <span
          className="ws-year-cursor"
          aria-hidden="true"
          style={{ left: geometry.agePct(ages[cursor]) }}
        >
          {dots.map(({ value, color }, i) => (
            <span key={i} style={{ top: (100 * geometry.y(value)) / FAN_H + '%', color }} />
          ))}
        </span>
        {preview !== null && (
          <div
            className="ws-year-preview"
            aria-hidden="true"
            style={preview < last / 2 ? { right: 6 } : { left: 6 }}
          >
            {details(preview)}
          </div>
        )}
      </div>
      <div className="ws-chart-axis" aria-hidden="true" hidden={tableOpen}>
        {geometry.axisTicks.map((tick) => (
          <span
            key={tick.age}
            data-current={tick.age === ages[cursor] || undefined}
            style={{ left: tick.leftPct }}
          >
            {tick.age}
          </span>
        ))}
      </div>
    </>
  )
}

export function FanAgePicker({ reader, pensionAge }: { reader: YearCursor; pensionAge?: number }) {
  const t = useTranslations('workspace.year')
  const chart = useTranslations('simulationCompact.chart')
  const { ages, age, index, retirementAge, picked, canFollow, setSelection, cancel } = reader
  return (
    <YearStepper ages={ages} index={index} onSelect={setSelection}>
      <span className="ws-year-picker">
        {t('age', { age })}
        <ChevronDown size={14} aria-hidden="true" />
        <select
          aria-label={t('pickYear')}
          value={picked < 0 && canFollow ? 'follow' : age}
          onChange={(event) => {
            cancel()
            setSelection(event.target.value === 'follow' ? null : Number(event.target.value))
          }}
        >
          {canFollow && <option value="follow">{t('follow', { age: retirementAge })}</option>}
          {ages.map((year) => (
            <option key={year} value={year}>
              {year === pensionAge
                ? chart('pensionMarker', { age: year })
                : t('age', { age: year })}
            </option>
          ))}
        </select>
      </span>
    </YearStepper>
  )
}
