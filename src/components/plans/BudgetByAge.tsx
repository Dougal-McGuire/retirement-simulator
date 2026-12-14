'use client'

import { ChevronDown } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import type { budgetYears } from '@/lib/simulation/strategyComparison'
import { useMoney } from '@/lib/hooks/useMoney'
import { YearColumns, YearStepper } from '@/components/workspace/YearStepper'
import { useYearCursor } from '@/components/workspace/useYearCursor'

interface Props {
  data: NonNullable<ReturnType<typeof budgetYears>>
  selected: number
  choose: (age: number) => void
}

export function BudgetByAge({ data, selected, choose }: Props) {
  const t = useTranslations('withdrawalPlanner.compare.breakdown.byAge')
  const explain = useTranslations('withdrawalPlanner.compare.breakdown')
  const counts = useTranslations('withdrawalPlanner.compare')
  const year = useTranslations('workspace.year')
  const format = useFormatter()
  const money = useMoney()
  const { ages, rows, common, worst } = data
  const first = ages[0]
  const reader = useYearCursor(ages, selected, first, (age) => choose(age ?? first), 'bars')
  const { index, cursor, age } = reader
  const { missed, held, paths, meanMonthlyGapReal: mean } = rows[index]
  const gap = mean === null ? null : money.withCents(mean)
  const text = [t('reading', { age, missed, paths }), gap && t('amount', { amount: gap })]
    .filter(Boolean)
    .join(' ')
  const count = (n: number) =>
    counts('count', { held: format.number(n), paths: format.number(paths) })
  function jump(next: number) {
    reader.cancel()
    choose(next)
  }
  return (
    <div className="budget-years" data-testid="budget-years">
      <div className="budget-years-header">
        <h3 id="budget-years-title">{t('axis')}</h3>
        <YearStepper index={index} ages={ages} onSelect={jump}>
          <span className="ws-year-picker">
            {year('age', { age })}
            <ChevronDown size={14} aria-hidden="true" />
            <select
              aria-label={t('age')}
              data-testid="breakdown-age"
              value={age}
              onChange={(event) => jump(Number(event.currentTarget.value))}
            >
              {ages.map((next) => (
                <option key={next} value={next}>
                  {year('age', { age: next })}
                </option>
              ))}
            </select>
          </span>
        </YearStepper>
      </div>
      <dl className="budget-years-readout">
        <div>
          <dt>{t('met')}</dt>
          <dd data-testid="breakdown-met">{count(held)}</dd>
        </div>
        <div>
          <dt>{t('missing')}</dt>
          <dd data-testid="breakdown-missed">{count(missed)}</dd>
        </div>
        <div>
          <dt>{t('mean')}</dt>
          <dd data-testid="breakdown-amount">{gap ?? '—'}</dd>
        </div>
      </dl>
      <div className="ws-gaps-series">
        <span className="ws-gaps-scale" aria-hidden="true">
          <span>{format.number(paths)}</span>
          <span>0</span>
        </span>
        <div
          role="slider"
          tabIndex={0}
          data-testid="breakdown-chart"
          className="ws-chart-plot ws-gaps-bars"
          aria-labelledby="budget-years-title"
          aria-describedby="budget-years-note"
          aria-valuemin={first}
          aria-valuemax={ages[ages.length - 1]}
          aria-valuenow={age}
          aria-valuetext={text}
          {...reader.events}
        >
          <YearColumns reader={reader}>
            {(i) => (
              <span
                className="ws-gaps-bar"
                style={{ height: `${(rows[i].missed / paths) * 100}%` }}
              />
            )}
          </YearColumns>
          {cursor !== index && (
            <span
              className="ws-gaps-hover"
              aria-hidden="true"
              style={cursor < reader.last / 2 ? { right: 4 } : { left: 4 }}
            >
              {year('age', { age: rows[cursor].age })} · {count(rows[cursor].missed)}
            </span>
          )}
        </div>
      </div>
      {common && worst && (
        <div className="ws-gaps-jumps">
          <button
            className="ws-text-link"
            type="button"
            aria-disabled={age === common.age}
            data-testid="breakdown-common"
            onClick={() => jump(common.age)}
          >
            {t(common.age === worst.age ? 'same' : 'common', { age: common.age })}
          </button>
          {common.age !== worst.age && (
            <button
              className="ws-text-link"
              type="button"
              aria-disabled={age === worst.age}
              data-testid="breakdown-worst"
              onClick={() => jump(worst.age)}
            >
              {t('largest', { age: worst.age })}
            </button>
          )}
        </div>
      )}
      <p className="rule-explainer" id="budget-years-note">
        {common ? t('yearNote') : t('hold', { paths })}
        {mean !== null && mean > 0 && mean < 0.01 && ` ${explain('subCent')}`}
      </p>
    </div>
  )
}
