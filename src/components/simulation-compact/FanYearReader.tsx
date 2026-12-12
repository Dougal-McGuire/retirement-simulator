'use client'

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown } from 'lucide-react'
import { useMoney } from '@/lib/hooks/useMoney'
import { Popover } from '@/components/workspace/Popover'
import { useYearSelection, YearStepper, YearCashflowLink } from '@/components/workspace/YearStepper'
import { FAN_H, type FanGeometry } from './fanGeometry'

import { FanYearTable, type FanPercentiles } from './FanYearTable'

interface FanYearReaderProps {
  ages: readonly number[]
  retirementAge: number
  values: FanPercentiles
  tableOpen: boolean
  hasSaved: boolean
  savedAt: (age: number) => number | null
  geometry: FanGeometry
  height?: number
  children: ReactNode
}

/** The plot and the accessible table are expensive to format. Pointer
 * previews stay here, so neither of them nor the ledger redraws on hover. */
export function FanYearReader({
  ages,
  retirementAge,
  values,
  savedAt,
  geometry,
  height,
  children,
  tableOpen,
  hasSaved,
}: FanYearReaderProps) {
  const t = useTranslations('workspace.year')
  const tt = useTranslations('assetsChart.tooltip')
  const chart = useTranslations('simulationCompact.chart')
  const money = useMoney()
  const { selection, setSelection } = useYearSelection()
  const pointer = useRef<number | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  const last = ages.length - 1
  if (last < 0) return null
  const clamp = (i: number) => Math.max(0, Math.min(last, i))
  const picked = typeof selection === 'number' ? ages.indexOf(selection) : -1
  const index = clamp(drag ?? (picked >= 0 ? picked : retirementAge - ages[0]))
  const age = ages[index]
  const canFollow = ages.includes(retirementAge)
  const median = money.full(values.p50[index])
  const low = values.p10[index]
  const high = values.p90[index]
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

  function details(i: number) {
    const saved = savedAt(ages[i])
    return (
      <div className="ws-year-values">
        <strong>{tt('label', { age: ages[i] })}</strong>
        <dl>
          {(['p90', 'p80', 'p50', 'p20', 'p10'] as const).map((percentile) => (
            <div key={percentile}>
              <dt>{tt(percentile === 'p50' ? 'median' : percentile)}</dt>
              <dd>{money.full(values[percentile][i])}</dd>
            </div>
          ))}
          {saved !== null && (
            <div className="ws-chart-tooltip-saved">
              <dt>{chart('savedMedian')}</dt>
              <dd>{money.full(saved)}</dd>
            </div>
          )}
        </dl>
      </div>
    )
  }

  const preview = hover === null ? null : clamp(hover)
  const cursor = preview ?? index
  return (
    <>
      <div
        className="ws-chart-plot"
        hidden={tableOpen}
        style={height ? { height } : undefined}
        role="slider"
        tabIndex={0}
        aria-label={t('slider')}
        aria-valuemin={ages[0]}
        aria-valuemax={ages[last]}
        aria-valuenow={age}
        aria-valuetext={t('value', { age, median, low: money.full(low), high: money.full(high) })}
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
          <span style={{ top: (100 * geometry.y(values.p50[cursor])) / FAN_H + '%' }} />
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
          <span key={tick.age} style={{ left: tick.leftPct }}>
            {tick.age}
          </span>
        ))}
      </div>
      <FanYearTable
        ages={ages}
        values={values}
        savedAt={savedAt}
        hasSaved={hasSaved}
        height={height}
        active={tableOpen ? index : null}
        onSelect={setSelection}
      />
      <div className="ws-year-reader">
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
        <Popover
          label={t('age', { age })}
          className="ws-year-median"
          trigger={(props) => (
            <button {...props}>
              <span>
                {t('median')} <ChevronDown size={14} aria-hidden="true" />
              </span>
              <strong data-testid="year-median">{median}</strong>
            </button>
          )}
        >
          {() => details(index)}
        </Popover>
        <span className="ws-year-range">
          <span>{t('range')}</span>
          <strong>
            {money.compact(low)} – {money.compact(high)}
          </strong>
        </span>
        <YearCashflowLink age={age} />
      </div>
    </>
  )
}
