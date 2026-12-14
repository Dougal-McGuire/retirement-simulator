import { ChevronDown } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useMemo, useRef, useState } from 'react'
import { revealWorkspaceRegion } from '../workspaceNav'
import { SegmentedRadio } from '@/components/ui/segmented-radio'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useMoney } from '@/lib/hooks/useMoney'
import type { ShortfallSummary } from '@/types'
import { yearlyGaps, type FundingGapTimeline } from '../fundingGapsByAge'
import { useYearCursor } from '../useYearCursor'
import { YearCashflowLink, YearColumns, YearStepper, useYearSelection } from '../YearStepper'

interface Props {
  timeline: FundingGapTimeline
  ages: number[]
  paths: number
  byAge: ShortfallSummary['byAge']
}

/** One bar per age, either first gaps or all gaps at that age. Moving the pointer only previews a different
 * year. A selection also moves the asset chart and cash-flow ledger. */
export function FundingGapChart({ timeline, ages, paths, byAge }: Props) {
  const t = useTranslations('workspace.shortfalls.gaps')
  const year = useTranslations('workspace.year')
  const format = useFormatter()
  const { selection, setSelection } = useYearSelection()
  const money = useMoney()
  const real = useDisplayReal()
  const [all, setAll] = useState(false)
  const header = useRef<HTMLDivElement>(null)
  const bars = useRef<HTMLDivElement>(null)
  const annual = useMemo(() => yearlyGaps(timeline, byAge), [timeline, byAge])
  const yearly = all ? annual : null
  const { rows, firstAge } = timeline
  const { peakAge, peakCount } = yearly ?? timeline
  const countAt = (i: number) => yearly?.rows[i].count ?? rows[i].first
  const reader = useYearCursor(
    ages,
    typeof selection === 'number' ? selection : null,
    // A view change is not a request to jump to a different age.
    timeline.peakAge,
    setSelection,
    'bars'
  )
  const { index, age, cursor } = reader
  const row = rows[index]
  const preview = rows[cursor]
  const current = yearly?.rows[index]
  const unit = t(real ? 'missingReal' : 'missingNominal')
  const gap = real ? current?.gap?.meanMonthlyGapReal : current?.gap?.meanMonthlyGapNominal
  const amount = gap === undefined ? null : money.withCents(gap)
  const reading = current
    ? [
        t('yearReading', { age, count: current.count, paths }),
        amount && t('amountReading', { label: unit, amount }),
      ]
        .filter(Boolean)
        .join(' ')
    : t('reading', { age, first: row.first, count: row.byAge, paths })
  const title = yearly ? 'atAge' : 'firstAt'
  function changeView(next: boolean) {
    reader.cancel()
    setAll(next)
    // Keep the new reading, plot and age labels together even if the
    // switch was the last visible control above the phone navigation.
    requestAnimationFrame(() => {
      if (header.current && bars.current) revealWorkspaceRegion(header.current, bars.current)
    })
  }
  function select(next: number) {
    reader.cancel()
    setSelection(next)
  }
  return (
    <div className="ws-gaps">
      <div ref={header} className="ws-gaps-head">
        <h4 id="gap-chart-title">
          {annual ? t('yearTitle') : t('title')}
          {annual && <span className="sr-only"> · {t(yearly ? 'all' : 'initial')}</span>}
        </h4>
        {annual && (
          <SegmentedRadio
            value={Boolean(yearly)}
            onChange={changeView}
            ariaLabel={t('mode')}
            className="ws-gaps-views"
            testId="gap-view"
            options={[
              { value: false, label: t('initial') },
              { value: true, label: t('all') },
            ]}
          />
        )}
      </div>
      <div className="ws-gaps-toolbar">
        <YearStepper ages={ages} index={index} onSelect={select}>
          <span className="ws-year-picker">
            {year('age', { age })}
            <ChevronDown size={14} aria-hidden="true" />
            <select
              data-testid="gap-age"
              aria-label={t('pick')}
              value={age}
              onChange={(event) => select(Number(event.target.value))}
            >
              {ages.map((choice) => (
                <option key={choice} value={choice}>
                  {year('age', { age: choice })}
                </option>
              ))}
            </select>
          </span>
        </YearStepper>
        <dl>
          <div>
            <dt>{t(title, { age })}</dt>
            {current ? (
              <dd data-testid="gap-year-count">{t('count', { count: current.count, paths })}</dd>
            ) : (
              <dd data-testid="gap-new-count">{format.number(row.first)}</dd>
            )}
          </div>
          <div>
            <dt>{current ? unit : t('byAge', { age })}</dt>
            {current ? (
              <dd data-testid="gap-year-month">{amount ?? '—'}</dd>
            ) : (
              <dd data-testid="gap-cumulative">{t('count', { count: row.byAge, paths })}</dd>
            )}
          </div>
        </dl>
        <YearCashflowLink age={age} testId="gap-to-cashflow" />
      </div>
      <div ref={bars} className="ws-gaps-series">
        <span aria-hidden="true" className="ws-gaps-scale">
          <span>{format.number(peakCount)}</span>
          <span>0</span>
        </span>
        <div
          role="slider"
          tabIndex={0}
          className="ws-chart-plot ws-gaps-bars"
          data-testid="gap-chart"
          aria-labelledby="gap-chart-title"
          aria-describedby="gap-chart-description"
          aria-valuemin={ages[0]}
          aria-valuemax={ages[ages.length - 1]}
          aria-valuenow={age}
          aria-valuetext={reading}
          {...reader.events}
        >
          <YearColumns reader={reader}>
            {(i) => (
              <span
                className="ws-gaps-bar"
                style={{ height: `${(countAt(i) / peakCount) * 100}%` }}
              />
            )}
          </YearColumns>
          {cursor !== index && (
            <span
              className="ws-gaps-hover"
              aria-hidden="true"
              style={cursor < reader.last / 2 ? { right: 4 } : { left: 4 }}
            >
              {t(title, { age: preview.age })} · {format.number(countAt(cursor))}
            </span>
          )}
        </div>
      </div>
      <div className="ws-gaps-jumps">
        <button
          type="button"
          className="ws-text-link"
          data-testid="gap-first"
          aria-disabled={age === firstAge}
          onClick={age === firstAge ? undefined : () => select(firstAge)}
        >
          {t(firstAge === peakAge ? 'same' : 'earliest', { age: firstAge })}
        </button>
        {firstAge !== peakAge && (
          <button
            type="button"
            className="ws-text-link"
            data-testid="gap-peak"
            aria-disabled={age === peakAge}
            onClick={age === peakAge ? undefined : () => select(peakAge)}
          >
            {t(yearly ? 'yearPeak' : 'peak', { age: peakAge })}
          </button>
        )}
      </div>
      <p id="gap-chart-description">{t(yearly ? 'yearDescription' : 'description')}</p>
    </div>
  )
}
