import { ChevronDown } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import type { FundingGapTimeline } from '../fundingGapsByAge'
import { useYearCursor } from '../useYearCursor'
import { YearCashflowLink, YearColumns, YearStepper, useYearSelection } from '../YearStepper'

interface Props {
  timeline: FundingGapTimeline
  ages: number[]
  paths: number
}

/** One bar per first gap. Moving the pointer only previews a different
 * year. A selection also moves the asset chart and cash-flow ledger. */
export function FundingGapChart({ timeline, ages, paths }: Props) {
  const t = useTranslations('workspace.shortfalls.gaps')
  const year = useTranslations('workspace.year')
  const format = useFormatter()
  const { selection, setSelection } = useYearSelection()
  const { rows, firstAge, peakAge, peakCount } = timeline
  const reader = useYearCursor(
    ages,
    typeof selection === 'number' ? selection : null,
    peakAge,
    setSelection,
    'bars'
  )
  const { index, age, cursor } = reader
  const row = rows[index]
  const preview = rows[cursor]
  function select(next: number) {
    reader.cancel()
    setSelection(next)
  }
  return (
    <div className="ws-gaps">
      <h4 id="gap-chart-title">{t('title')}</h4>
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
            <dt>{t('firstAt', { age })}</dt>
            <dd data-testid="gap-new-count">{format.number(row.first)}</dd>
          </div>
          <div>
            <dt>{t('byAge', { age })}</dt>
            <dd data-testid="gap-cumulative">{t('count', { count: row.byAge, paths })}</dd>
          </div>
        </dl>
        <YearCashflowLink age={age} testId="gap-to-cashflow" />
      </div>
      <div className="ws-gaps-series">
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
          aria-valuetext={t('reading', { age, first: row.first, count: row.byAge, paths })}
          {...reader.events}
        >
          <YearColumns reader={reader}>
            {(i) => (
              <span
                className="ws-gaps-bar"
                style={{ height: `${(rows[i].first / peakCount) * 100}%` }}
              />
            )}
          </YearColumns>
          {cursor !== index && (
            <span
              className="ws-gaps-hover"
              aria-hidden="true"
              style={cursor < reader.last / 2 ? { right: 4 } : { left: 4 }}
            >
              {t('firstAt', { age: preview.age })} · {format.number(preview.first)}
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
            {t('peak', { age: peakAge })}
          </button>
        )}
      </div>
      <p id="gap-chart-description">{t('description')}</p>
    </div>
  )
}
