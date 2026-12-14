'use client'

import { useState, useRef, useEffect, type ReactNode } from 'react'
import { useMoney } from '@/lib/hooks/useMoney'
import { visibleFanTicks } from './fanTicks'
import type { YearCursor } from '@/components/workspace/useYearCursor'
import { useTranslations } from 'next-intl'
import { ChevronDown } from 'lucide-react'
import { ageOption, CalendarYear, YearStepper } from '@/components/workspace/YearStepper'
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
  const money = useMoney()
  // The short expanded chart labels alternate lines. Count from
  // zero when the plot shows differences on either side of the plan.
  const baseline = Math.max(
    0,
    geometry.gridLines.findIndex((tick) => tick.value === 0)
  )
  return (
    <div className="ws-asset-frame" hidden={tableOpen}>
      <div className="ws-asset-ticks" aria-hidden="true">
        {geometry.gridLines.map(({ value, topPct }, index) => (
          <span
            key={value}
            className="ws-chart-ylabel"
            data-minor={index % 2 !== baseline % 2 || undefined}
            style={{ top: `clamp(8px, ${topPct}, 100% - 8px)` }}
          >
            {money.axis(value)}
          </span>
        ))}
      </div>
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
      <FanAgeAxis geometry={geometry} selected={ages[cursor]} />
    </div>
  )
}

function FanAgeAxis({ geometry, selected }: { geometry: FanGeometry; selected: number }) {
  const ref = useRef<HTMLDivElement>(null)
  // Start with a sparse scale on prerendered pages. Measure only when
  // the chart resizes, never as the reader moves over individual years.
  const [width, setWidth] = useState(176)
  useEffect(() => {
    const axis = ref.current
    if (!axis || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width)
    })
    observer.observe(axis)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className="ws-chart-axis" aria-hidden="true">
      {visibleFanTicks(geometry, selected, width).map(({ age, inset, active, leftPct }) => (
        <span
          key={age}
          data-current={active || undefined}
          style={{ left: `clamp(${inset}px, ${leftPct}, 100% - ${inset}px)` }}
        >
          {age}
        </span>
      ))}
    </div>
  )
}

export function FanAgePicker({
  reader,
  pensionAge,
  currentAge,
}: {
  reader: YearCursor
  pensionAge?: number
  currentAge?: number
}) {
  const t = useTranslations('workspace.year')
  const chart = useTranslations('simulationCompact.chart')
  const { ages, age, index, retirementAge, picked, canFollow, setSelection, cancel } = reader
  return (
    <YearStepper ages={ages} index={index} onSelect={setSelection}>
      <span className="ws-year-picker">
        {t('age', { age })}
        <ChevronDown size={14} aria-hidden="true" />
        <CalendarYear currentAge={currentAge} age={age} />
        <select
          aria-label={t('pickYear')}
          value={picked < 0 && canFollow ? 'follow' : age}
          onChange={(event) => {
            cancel()
            setSelection(event.target.value === 'follow' ? null : Number(event.target.value))
          }}
        >
          {canFollow && (
            <option value="follow">
              {ageOption(t('follow', { age: retirementAge }), retirementAge, currentAge)}
            </option>
          )}
          {ages.map((year) => (
            <option key={year} value={year}>
              {ageOption(
                year === pensionAge
                  ? chart('pensionMarker', { age: year })
                  : t('age', { age: year }),
                year,
                currentAge
              )}
            </option>
          ))}
        </select>
      </span>
    </YearStepper>
  )
}
