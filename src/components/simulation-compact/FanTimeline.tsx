'use client'

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown } from 'lucide-react'
import { YearStepper } from '@/components/workspace/YearStepper'
import { FAN_H, type FanGeometry } from './fanGeometry'

/** One interaction model in the workspace and in multi-plan comparisons.
 * Moving a mouse previews. A click, a completed scrub or a key commits. */
export function useFanCursor(
  ages: readonly number[],
  selectedAge: number | null,
  retirementAge: number,
  setSelection: (age: number | null) => void
) {
  const pointer = useRef<number | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  const last = ages.length - 1
  const clamp = (i: number) => Math.max(0, Math.min(last, i))
  const picked = selectedAge === null ? -1 : ages.indexOf(selectedAge)
  const index = clamp(drag ?? (picked >= 0 ? picked : retirementAge - ages[0]))
  const age = ages[index]
  const canFollow = ages.includes(retirementAge)
  const position = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return clamp(Math.round(((event.clientX - rect.left) / Math.max(1, rect.width)) * last))
  }

  function cancel() {
    pointer.current = null
    setDrag(null)
    setHover(null)
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const to: Record<string, number> = {
      Home: 0,
      End: last,
      PageUp: index + 5,
      PageDown: index - 5,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
    }
    const next = to[event.key]
    if (typeof next !== 'number') return
    event.preventDefault()
    cancel()
    setSelection(ages[clamp(next)])
  }

  const preview = hover === null ? null : clamp(hover)
  const cursor = preview ?? index
  return {
    ages,
    age,
    index,
    retirementAge,
    picked,
    canFollow,
    cursor,
    preview,
    pointer,
    position,
    move,
    cancel,
    setSelection,
    setDrag,
    setHover,
    last,
  }
}

type Reader = ReturnType<typeof useFanCursor>

interface FanPlotProps {
  reader: Reader
  tableOpen: boolean
  label: string
  valueText: string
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
  height,
  geometry,
  dots,
  details,
  children,
}: FanPlotProps) {
  const {
    ages,
    age,
    cursor,
    preview,
    pointer,
    position,
    move,
    cancel,
    setSelection,
    setDrag,
    setHover,
    last,
  } = reader
  return (
    <>
      <div
        className="ws-chart-plot"
        hidden={tableOpen}
        style={height ? { height } : undefined}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={ages[0]}
        aria-valuemax={ages[last]}
        aria-valuenow={age}
        aria-valuetext={valueText}
        onKeyDown={move}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return
          pointer.current = event.pointerId
          event.currentTarget.setPointerCapture(event.pointerId)
          setHover(null)
          setDrag(position(event))
        }}
        onPointerMove={(event) => {
          if (pointer.current === event.pointerId) setDrag(position(event))
          else if (event.pointerType === 'mouse') setHover(position(event))
        }}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return
          // Vertical page pans cancel the pointer. Commit only a tap or
          // horizontal scrub and keep it when the finger leaves the screen.
          setSelection(ages[position(event)])
          cancel()
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onPointerLeave={() => setHover(null)}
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

export function FanAgePicker({ reader }: { reader: Reader }) {
  const t = useTranslations('workspace.year')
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
              {t('age', { age: year })}
            </option>
          ))}
        </select>
      </span>
    </YearStepper>
  )
}
