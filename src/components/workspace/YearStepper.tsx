'use client'

import { useChartNavigation } from './ChartViewport'
import { useCallback, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import type { LedgerSelection } from '@/components/charts/cashflowSankeyModel'
import { yearForAge } from '@/lib/simulation/cashFlows'
import { useActivePlanId } from '@/lib/stores/simulationStore'
import { useWorkspace } from './WorkspaceProvider'
import { useWorkspaceUiStore } from './useWorkspaceUiStore'
import type { YearCursor } from './useYearCursor'
import './year.css'

/** Only an explicit year choice travels between tabs. Hovering, scrolling
 * or just looking at the default year still lets it track retirement age. */
export function useYearSelection() {
  const planId = useActivePlanId()
  const selection = useWorkspaceUiStore(({ inspection }) =>
    inspection?.planId === planId ? inspection.year : null
  )
  const setSelection = useCallback(
    (year: LedgerSelection | null) => {
      useWorkspaceUiStore.setState({ inspection: year === null ? null : { planId, year } })
    },
    [planId]
  )
  return { selection, setSelection }
}

/** A plan has one calendar for its booked ages. The first visible year
 * can be a zoom boundary or retirement, so callers supply today's age.
 * The public example and comparisons across different starting ages use ages alone. */
export function ageOption(label: string, age: number, currentAge?: number) {
  return currentAge === undefined ? label : `${label} · ${yearForAge(age, currentAge)}`
}
export function CalendarYear({ age, currentAge }: { age: number; currentAge?: number }) {
  if (currentAge === undefined) return null
  return (
    <small aria-hidden="true" className="ws-calendar-year">
      {yearForAge(age, currentAge)}
    </small>
  )
}

interface YearStepperProps {
  ages: readonly number[]
  index: number
  onSelect: (year: number) => void
  children: ReactNode
}

/** A result at a particular age. The period is the same in coverage,
 * the funding chart and an individual rule's annual spending breakdown. */
export function AgeStepper({
  ages,
  index,
  onSelect,
  currentAge,
  label,
  testId,
}: Omit<YearStepperProps, 'children'> & { currentAge: number; label: string; testId: string }) {
  const t = useTranslations('workspace.year')
  const age = ages[index]
  return (
    <YearStepper ages={ages} index={index} onSelect={onSelect}>
      <span className="ws-year-picker">
        {t('age', { age })}
        <ChevronDown size={14} aria-hidden="true" />
        <CalendarYear age={age} currentAge={currentAge} />
        <select
          aria-label={label}
          data-testid={testId}
          value={age}
          onChange={(event) => onSelect(Number(event.target.value))}
        >
          {ages.map((choice) => (
            <option key={choice} value={choice}>
              {ageOption(t('age', { age: choice }), choice, currentAge)}
            </option>
          ))}
        </select>
      </span>
    </YearStepper>
  )
}

export function YearStepper({ ages, index, onSelect, children }: YearStepperProps) {
  const t = useTranslations('workspace.year')
  return (
    <div className="ws-year-stepper">
      <button
        type="button"
        data-testid="previous-year"
        aria-label={t('previous')}
        disabled={index <= 0}
        onClick={() => onSelect(ages[index - 1])}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      {children}
      <button
        type="button"
        data-testid="next-year"
        aria-label={t('next')}
        disabled={index < 0 || index >= ages.length - 1}
        onClick={() => onSelect(ages[index + 1])}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  )
}

/** A link to the booked year, including a working year before retirement. */
export function YearCashflowLink({
  age,
  testId = 'year-cashflow',
}: {
  age: number
  testId?: string
}) {
  const t = useTranslations('workspace.year')
  const navigate = useChartNavigation()
  const { scrollToSection } = useWorkspace()
  const { setSelection } = useYearSelection()
  return (
    <button
      type="button"
      className="ws-year-link"
      data-testid={testId}
      aria-label={t('cashflow', { age })}
      onClick={() => {
        setSelection(age)
        navigate(() => scrollToSection('cashflow', { focus: true }))
      }}
    >
      <span>{t('cashflow', { age })}</span>
      <span>{t('shortLink')}</span>
      <ArrowRight size={16} aria-hidden="true" />
    </button>
  )
}

/** Keep the cursor first, then the end labels, then five- or ten-year ticks.
 * A label pinned to the edge needs more clearance on its inside than a
 * centered label. Allow nine pixels per tabular digit plus the padding. */
function yearLabels(ages: readonly number[], cursor: number, width: number, points: boolean) {
  const last = ages.length - 1
  const column = width / (points && last > 0 ? last : ages.length)
  const step = Math.max(5, Math.ceil(35 / column / 5) * 5)
  const labels = new Map<number, 'start' | 'center' | 'end'>()
  const used: { left: number; right: number }[] = []
  function place(i: number) {
    if (i < 0 || i > last || labels.has(i)) return
    const size = String(ages[i]).length * 9 + 4
    const center = (i + (points && last > 0 ? 0 : 0.5)) * column
    const align = center < size / 2 ? 'start' : center + size / 2 > width ? 'end' : 'center'
    const left =
      align === 'start'
        ? i * column
        : align === 'end'
          ? (points ? i : i + 1) * column - size
          : center - size / 2
    const right = left + size
    if (used.some((tick) => tick.right + 3 > left && tick.left < right + 3)) return
    labels.set(i, align)
    used.push({ left, right })
  }
  place(cursor)
  place(0)
  place(last)
  ages.forEach((age, i) => {
    if (age % step === 0) place(i)
  })
  return labels
}

/** One column per year. Both the budget schedule and booked cash flows
 * keep the selected year visible when the pointer previews another. */
export function YearColumns({
  reader,
  children,
  points = false,
}: {
  reader: YearCursor
  /** Point charts put their first and last samples on the edges. */
  points?: boolean
  children?: (index: number) => ReactNode
}) {
  const { ages, cursor, index } = reader
  const [width, setWidth] = useState(180)
  const measure = useCallback((first: HTMLSpanElement | null) => {
    if (!first?.parentElement || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width)
    })
    observer.observe(first.parentElement)
    return () => observer.disconnect()
  }, [])
  const labels = yearLabels(ages, cursor, width, points)
  return ages.map((year, i) => (
    <span
      className="ws-bar-column"
      style={
        points
          ? { left: ages.length === 1 ? '50%' : `${(i * 100) / (ages.length - 1)}%` }
          : undefined
      }
      key={year}
      ref={i === 0 ? measure : undefined}
      aria-hidden="true"
      data-current={i === cursor || undefined}
      data-pinned={(i === index && cursor !== index) || undefined}
      data-edge={labels.get(i)}
    >
      {children?.(i)}
      {labels.has(i) && (
        <span className="cf-axis-label" data-target-age={year}>
          {year}
        </span>
      )}
    </span>
  ))
}
