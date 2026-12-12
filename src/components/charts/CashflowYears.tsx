'use client'

import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Table2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import type { AnnualCashFlow } from '@/types'
import { YearStepper } from '@/components/workspace/YearStepper'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import {
  RETIREMENT_SUM,
  type LedgerSelection,
  type ResolvedLedgerSelection,
} from './cashflowSankeyModel'

const columns = [
  'savings',
  'incomeGross',
  'incomeTax',
  'expenses',
  'portfolioWithdrawal',
  'capitalGainsTax',
  'shortfall',
  'portfolioContribution',
  'closingAssets',
] as const satisfies readonly (keyof AnnualCashFlow)[]

export type LedgerMeasure = (typeof columns)[number]
interface AnnualSeries {
  series: AnnualCashFlow[]
  ages: number[]
  measure: LedgerMeasure
  money: (value: number) => string
}

/** The strip and the selected column read the same booked means. A drag
 * previews one age here without re-laying out the whole diagram until release. */
function YearBars({
  series,
  ages,
  measure,
  money,
  selected,
  retirementAge,
  onSelect,
  onMeasure,
  showYears,
}: AnnualSeries & {
  selected: ResolvedLedgerSelection
  retirementAge: number
  onSelect: (year: LedgerSelection | null) => void
  onMeasure: (measure: LedgerMeasure) => void
  showYears: () => void
}) {
  const t = useTranslations('cashflowResults')
  const reader = useYearCursor(ages, selected.fromAge, retirementAge, onSelect, 'bars')
  const { age, cursor, events, index, last } = reader
  const peak = Math.max(1, ...series.map((row) => row[measure]))
  // A label at each end, a few evenly spaced reference ages, and the
  // cursor. Leave the cursor room even at the 320px breakpoint.
  const clearance = Math.ceil(ages.length * 0.12)
  const step = Math.max(5, Math.ceil(clearance / 5) * 5)
  function showLabel(i: number) {
    if (i === cursor) return true
    if (Math.abs(i - cursor) < clearance) return false
    return (
      i === 0 || i === last || (i >= clearance && last - i >= clearance && ages[i] % step === 0)
    )
  }
  const unit = t(`timeline.${measure}`)
  const label = (index: number) => `${t('age')} ${ages[index]} · ${money(series[index][measure])}`
  return (
    <div className="cf-trend" data-sum={selected.sum || undefined}>
      <div className="cf-trend-top">
        {!selected.sum ? (
          <>
            <label className="cf-choose">
              <span>{unit}</span>
              <ChevronDown size={14} aria-hidden="true" />
              <select
                value={measure}
                data-testid="cashflow-measure"
                aria-label={t('timeline.pick')}
                onChange={(event) => {
                  const key = columns.find((entry) => entry === event.target.value)
                  if (key) onMeasure(key)
                }}
              >
                {columns.map((key) => (
                  <option key={key} value={key}>
                    {t(key)}
                  </option>
                ))}
              </select>
            </label>
            <span className="cf-trend-value">
              <span>
                {t('age')} {ages[cursor]}
              </span>
              <strong data-testid="cashflow-value">{money(series[cursor][measure])}</strong>
            </span>
          </>
        ) : (
          <strong>{t('timeline.sumRange', { from: selected.fromAge, to: selected.toAge })}</strong>
        )}
        <button
          type="button"
          className="cf-years-link"
          data-testid="cashflow-show-years"
          aria-controls="cashflow-years"
          onClick={showYears}
          aria-label={t('timeline.every')}
        >
          <Table2 size={16} aria-hidden="true" />
          <span>{t('timeline.every')}</span>
        </button>
      </div>
      {!selected.sum && (
        <div
          className="cf-bars"
          role="slider"
          data-testid="cashflow-bars"
          data-measure={measure}
          tabIndex={0}
          aria-label={unit}
          aria-valuemin={ages[0]}
          aria-valuemax={ages[last]}
          aria-valuenow={age}
          aria-valuetext={label(index)}
          {...events}
        >
          {ages.map((year, i) => {
            const value = series[i][measure]
            return (
              <span
                key={year}
                aria-hidden="true"
                data-current={i === cursor || undefined}
                data-pinned={(i === index && cursor !== index) || undefined}
                data-edge={
                  i < ages.length * 0.04
                    ? 'start'
                    : i > last - ages.length * 0.04
                      ? 'end'
                      : undefined
                }
              >
                <span className="cf-bar" style={{ height: `${(100 * value) / peak}%` }} />
                {showLabel(i) && <span className="cf-axis-label">{year}</span>}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface ControlProps extends AnnualSeries {
  selected: ResolvedLedgerSelection
  retirementAge: number
  firstPension?: number
  onSelect: (year: LedgerSelection | null) => void
  onMeasure: (measure: LedgerMeasure) => void
  showYears: () => void
  selectRef: RefObject<HTMLSelectElement | null>
  real: boolean
  children?: ReactNode
}

export function CashflowControls({
  selected,
  ages,
  retirementAge,
  firstPension,
  onSelect,
  selectRef,
  real,
  children,
  ...rest
}: ControlProps) {
  const t = useTranslations('cashflowResults')
  const ts = useTranslations('cashflowSankey')
  const hasRetirement = ages.includes(retirementAge)
  const isYear = (age: number) => !selected.sum && selected.fromAge === age
  return (
    <>
      <div className="cf-pick-year">
        <YearStepper ages={ages} index={selected.index} onSelect={onSelect}>
          <span className="ws-year-picker">
            {selected.sum ? (
              t('timeline.sum')
            ) : (
              <span>
                <span className="cf-age">{t('age')} </span>
                {selected.fromAge}
              </span>
            )}
            <ChevronDown size={14} aria-hidden="true" />
            <select
              ref={selectRef}
              data-testid="cashflow-year-select"
              aria-label={t('age')}
              value={selected.sum ? RETIREMENT_SUM : String(selected.fromAge)}
              onChange={(event) =>
                onSelect(
                  event.target.value === RETIREMENT_SUM
                    ? RETIREMENT_SUM
                    : Number(event.target.value)
                )
              }
            >
              {hasRetirement && <option value={RETIREMENT_SUM}>{ts('wholeRetirement')}</option>}
              {ages.map((age) => (
                <option key={age} value={age}>
                  {t('age')} {age}
                </option>
              ))}
            </select>
          </span>
        </YearStepper>
        <div className="cf-jumps">
          {hasRetirement && (
            <button
              type="button"
              data-testid="cashflow-retirement"
              onClick={() => onSelect(null)}
              aria-pressed={isYear(retirementAge)}
              aria-description={t('timeline.follow', { age: retirementAge })}
            >
              <span>{t('timeline.retire')}</span>
              <strong>{retirementAge}</strong>
            </button>
          )}
          {firstPension !== undefined && firstPension !== retirementAge && (
            <button
              type="button"
              data-testid="cashflow-pension"
              onClick={() => onSelect(firstPension)}
              aria-pressed={isYear(firstPension)}
              aria-description={t('timeline.first', { age: firstPension })}
            >
              <span>{t('timeline.pension')}</span>
              <strong>{firstPension}</strong>
            </button>
          )}
          {hasRetirement && (
            <button
              type="button"
              data-testid="cashflow-sum"
              onClick={() => onSelect(RETIREMENT_SUM)}
              aria-pressed={selected.sum}
              aria-description={ts('wholeRetirement')}
            >
              {t('timeline.sum')}
            </button>
          )}
        </div>
      </div>
      <span className="ws-cashflow-unit" data-testid="cashflow-unit">
        {selected.sum ? ts(real ? 'unitReal' : 'unitNominal') : t(real ? 'real' : 'nominal')}
      </span>
      {children}
      <YearBars
        {...rest}
        selected={selected}
        ages={ages}
        retirementAge={retirementAge}
        onSelect={onSelect}
      />
    </>
  )
}

/** The fixed age stays outside the horizontally paged part of the table.
 * Measure the actual viewport (including any desktop scrollbar) so a page
 * contains whole amounts on a phone and as many columns as fit on a tablet. */
function tablePage(region: HTMLDivElement) {
  const age = region.querySelector('thead th')?.getBoundingClientRect().width ?? 0
  const space = region.clientWidth - age
  const count = Math.max(1, Math.min(columns.length, Math.floor(space / 114)))
  const width = space / count
  const first =
    width > 0
      ? Math.max(0, Math.min(columns.length - count, Math.round(region.scrollLeft / width)))
      : 0
  return { first, count, width, age }
}

function ColumnSteps({ viewport }: { viewport: RefObject<HTMLDivElement | null> }) {
  const t = useTranslations('cashflowResults.timeline')
  const [page, setPage] = useState<{ first: number; count: number }>({
    first: 0,
    count: columns.length,
  })

  useEffect(() => {
    const region = viewport.current
    if (!region) return
    function update() {
      if (!region?.clientWidth) return
      const { first, count } = tablePage(region)
      setPage((prev) => (prev.first === first && prev.count === count ? prev : { first, count }))
    }
    const observer = new ResizeObserver(update)
    observer.observe(region)
    region.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      observer.disconnect()
      region.removeEventListener('scroll', update)
    }
  }, [viewport])
  const shift = (direction: number) => {
    const region = viewport.current
    if (!region) return
    const { first, count, width } = tablePage(region)
    region.scrollLeft = (first + direction * count) * width
  }
  if (page.count >= columns.length) return null
  return (
    <div className="cf-columns">
      <button
        type="button"
        aria-label={t('previousColumns')}
        data-testid="cashflow-columns-back"
        disabled={page.first === 0}
        onClick={() => shift(-1)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <span aria-live="polite" aria-atomic="true">
        {page.first + 1}–{page.first + page.count} / {columns.length}
      </span>
      <button
        type="button"
        aria-label={t('nextColumns')}
        data-testid="cashflow-columns-next"
        disabled={page.first + page.count >= columns.length}
        onClick={() => shift(1)}
      >
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

export interface YearsHandle {
  show: () => void
}

/** Keep the chosen year and column in view inside the ledger. Opening it
 * from the chart also moves the keyboard to the matching row. */
export const AllYearsTable = memo(function AllYearsTable({
  series,
  ages,
  selectedIndex,
  money,
  onSelectAge,
  measure,
  ref,
}: AnnualSeries & {
  selectedIndex: number
  onSelectAge: (age: number) => void
  ref: Ref<YearsHandle>
}) {
  const t = useTranslations('cashflowResults')
  const ts = useTranslations('cashflowSankey')
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const disclosure = useRef<HTMLDetailsElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const focusRow = useRef(false)

  const reveal = useCallback(
    (resized = false) => {
      const region = viewport.current
      if (!region?.clientWidth) return
      const row =
        region.querySelector<HTMLTableRowElement>('tr[data-selected]') ??
        region.querySelector<HTMLTableRowElement>('tbody tr')
      if (!row) return
      const { count, width, age } = tablePage(region)
      region.style.setProperty('--cf-column', `${width}px`)
      region.style.setProperty('--cf-age', `${age}px`)
      const header = region.querySelector('thead')?.offsetHeight ?? 0
      region.scrollTop = row.offsetTop - (region.clientHeight + header - row.offsetHeight) / 2
      const first = Math.min(
        columns.length - count,
        Math.max(0, columns.indexOf(measure) - Math.floor((count - 1) / 2))
      )
      region.scrollLeft = row.cells[first + 1].offsetLeft - age
      if (focusRow.current) {
        focusRow.current = false
        row.querySelector('button')?.focus({ preventScroll: true })
        disclosure.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      } else if (resized && row.contains(document.activeElement)) {
        // A rotation can move the whole table as the diagram above reflows.
        // Moving the page is only appropriate while the user is in this row.
        const bounds = row.getBoundingClientRect()
        if (bounds.bottom > window.innerHeight || bounds.top < 0) {
          disclosure.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
        }
      }
    },
    [measure]
  )

  useLayoutEffect(() => {
    const region = viewport.current
    if (!open || !region) return
    reveal()
    const observer = new ResizeObserver(() => reveal(true))
    observer.observe(region)
    return () => observer.disconnect()
  }, [open, selectedIndex, series, reveal])

  useImperativeHandle(ref, () => ({
    show() {
      focusRow.current = true
      if (open) reveal()
      else setOpen(true)
    },
  }))

  return (
    <details
      ref={disclosure}
      className="ws-disclosure cf-years"
      id="cashflow-years"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{t('allYears')}</summary>
      {open && (
        <div className="ws-disclosure-body">
          <div className="cf-table-tools">
            <p className="ws-footnote">{ts('ledger.rowHint')}</p>
            <ColumnSteps viewport={viewport} />
          </div>
          <div
            className="ws-cashflow-table"
            ref={viewport}
            tabIndex={0}
            role="region"
            aria-label={t('allYears')}
          >
            <table lang={locale}>
              <caption className="sr-only">{t('allYears')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('age')}</th>
                  {columns.map((key) => (
                    <th
                      key={key}
                      scope="col"
                      data-measure={measure === key || undefined}
                      aria-label={t(key)}
                    >
                      {key === 'savings'
                        ? t('timeline.savings')
                        : key === 'capitalGainsTax'
                          ? t('timeline.taxOnGains')
                          : t(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {series.map((entry, i) => {
                  const isSelected = selectedIndex === i
                  return (
                    <tr
                      key={ages[i]}
                      onClick={() => onSelectAge(ages[i])}
                      data-selected={isSelected || undefined}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={ts('ledger.selectRow', { age: ages[i] })}
                        >
                          {ages[i]}
                        </button>
                      </th>
                      {columns.map((key) => (
                        <td key={key} data-measure={measure === key || undefined}>
                          {money(entry[key])}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="ws-footnote">{t('tableNote')}</p>
        </div>
      )}
    </details>
  )
})
