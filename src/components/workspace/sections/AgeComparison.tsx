import type { ReactNode, RefObject } from 'react'
import { ArrowRight, ChevronDown, Table2 } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import type { RetirementAgeComparison, RetirementAgeRow } from '@/lib/simulation/retirementFrontier'
import { Button } from '@/components/ui/button'
import { YearColumns, YearStepper } from '../YearStepper'
import { useYearCursor } from '../useYearCursor'
import './age-comparison.css'

interface ReadoutProps {
  row?: RetirementAgeRow
  goal: number
  paths: number
  testId: string
  children: ReactNode
}

function AgeReadout({ row, goal, paths, testId, children }: ReadoutProps) {
  const t = useTranslations('workspace.agePlanner')
  const locale = useLocale()
  const money = useMoney()
  return (
    <div className="age-readout" data-testid={testId}>
      <div className="age-readout-head">{children}</div>
      {row ? (
        <dl>
          <div>
            <dt>{t('explore.success')}</dt>
            <dd data-testid="age-success">{formatSimulationRate(row.successRate, locale, goal)}</dd>
            <dd className="age-hits">
              {t('explore.paths', { hits: Math.round((row.successRate * paths) / 100), paths })}
            </dd>
          </div>
          <div>
            <dt>{t('explore.limit')}</dt>
            <dd data-testid="age-supported" data-missing={row.monthlyLimit === null || undefined}>
              {row.monthlyLimit === null ? t('unfunded') : money.full(row.monthlyLimit)}
            </dd>
          </div>
        </dl>
      ) : (
        <p>{t('explore.outside')}</p>
      )}
    </div>
  )
}

interface Props {
  data: RetirementAgeComparison
  planned: number
  goal: number
  selectionRef: RefObject<HTMLSelectElement | null>
  selected: number
  onSelect: (age: number) => void
  onShowTable: (age: number) => void
  onApply: (age: number) => void
  unavailable?: string
}

/** Every bar is one retirement date from this fixed-budget test. Choosing
 * a year inspects its actual row. Applying it is a separate plan edit. */
export function AgeComparison({
  data,
  planned,
  goal,
  selected,
  selectionRef,
  onSelect,
  onShowTable,
  onApply,
  unavailable,
}: Props) {
  const t = useTranslations('workspace.agePlanner')
  const locale = useLocale()
  const money = useMoney()
  const format = useFormatter()
  const { rows, earliestAge, paths } = data
  const ages = rows.map(({ age }) => age)
  const multi = rows.length > 1
  const allZero = rows.every((entry) => entry.successRate === 0)
  const bars = useYearCursor(
    ages,
    selected,
    planned,
    (age) => {
      if (age !== null) onSelect(age)
    },
    'bars'
  )
  const row = rows[bars.index]
  const current = rows.find(({ age }) => age === planned)
  const rateChange = useTranslations('simulationCompact.compare.rateChange')
  const change =
    current?.monthlyLimit != null && row.monthlyLimit !== null
      ? row.monthlyLimit - current.monthlyLimit
      : null
  const select = (age: number) => {
    bars.cancel()
    onSelect(age)
  }
  const rate = (entry: RetirementAgeRow) => formatSimulationRate(entry.successRate, locale, goal)
  const percent = (value: number) =>
    format.number(value / 100, { style: 'percent', maximumFractionDigits: 0 })
  const amount = row.monthlyLimit === null ? t('unfunded') : money.full(row.monthlyLimit)
  const hits = Math.round((row.successRate * paths) / 100)
  const preview = bars.preview === null ? null : rows[bars.preview]
  const zeroLabel = allZero ? t('explore.zero', { rate: percent(0) }) : null
  const mark = { bottom: goal + '%' }
  return (
    <div className="age-comparison" data-testid="age-comparison">
      <div className="age-choices">
        <AgeReadout testId="age-planned" row={current} goal={goal} paths={paths}>
          <strong>{t('explore.planned', { age: planned })}</strong>
        </AgeReadout>
        <AgeReadout testId="age-inspected" row={row} goal={goal} paths={paths}>
          {multi ? (
            <YearStepper ages={ages} index={bars.index} onSelect={select}>
              <label className="age-pick">
                <span aria-hidden="true">{t('explore.at', { age: row.age })}</span>
                <select
                  ref={selectionRef}
                  aria-label={t('explore.selection')}
                  data-testid="age-selection"
                  value={row.age}
                  onChange={(event) => select(Number(event.target.value))}
                >
                  {ages.map((age) => (
                    <option key={age} value={age}>
                      {t('explore.at', { age })}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </label>
            </YearStepper>
          ) : (
            <strong>{t('explore.at', { age: row.age })}</strong>
          )}
        </AgeReadout>
      </div>
      {current && (
        <div className="age-difference" data-testid="age-difference">
          <span>{t('explore.difference', { age: planned })}</span>
          <span>
            <span className="sr-only">{t('explore.success')} </span>
            <strong data-testid="age-rate-change">
              {formatSimulationRateDelta(row.successRate - current.successRate, locale, rateChange)}
            </strong>
          </span>
          <span>
            <span className="sr-only">{t('explore.limit')} </span>
            {change === null ? (
              <>
                <span className="sr-only">{t('explore.missing')}</span>
                <span aria-hidden="true">—</span>
              </>
            ) : (
              <>
                <strong data-testid="age-budget-change" data-sign={Math.sign(change)}>
                  {money.signed(change)}
                </strong>
                {t('explore.perMonth')}
              </>
            )}
          </span>
        </div>
      )}
      {multi && (
        <>
          <div className="age-chart-key">
            <strong>{t('explore.chart')}</strong>
            <span>{t('explore.target', { goal: percent(goal) })}</span>
          </div>
          <div className="age-series">
            <div className="age-axis" aria-hidden="true">
              <span style={{ bottom: '100%' }}>{percent(100)}</span>
              <span style={{ bottom: '50%' }}>{percent(50)}</span>
              <span style={{ bottom: 0 }}>{percent(0)}</span>
            </div>
            <div
              role="slider"
              className="age-bars"
              data-testid="age-comparison-chart"
              tabIndex={0}
              aria-label={t('explore.chart')}
              aria-valuemin={ages[0]}
              aria-valuemax={ages[bars.last]}
              aria-valuenow={row.age}
              aria-valuetext={[
                t('explore.reading', {
                  age: row.age,
                  rate: rate(row),
                  count: t('count', { hits, paths }),
                  amount,
                }),
                zeroLabel,
              ]
                .filter(Boolean)
                .join(' ')}
              {...bars.events}
            >
              <YearColumns reader={bars}>
                {(i) => (
                  <span
                    className="age-bar"
                    data-met={rows[i].successRate >= goal || undefined}
                    style={{ height: rows[i].successRate + '%' }}
                  />
                )}
              </YearColumns>
              <span aria-hidden="true" className="age-target" style={mark} />
              {zeroLabel && (!preview || preview === row) && (
                <span className="age-zero-rates" aria-hidden="true" data-testid="age-zero-rates">
                  {zeroLabel}
                </span>
              )}
              {preview && preview !== row && (
                <span
                  className="age-hover"
                  aria-hidden="true"
                  style={bars.cursor < bars.last / 2 ? { right: 4 } : { left: 4 }}
                >
                  {t('explore.at', { age: preview.age })} · {rate(preview)}
                </span>
              )}
            </div>
          </div>
        </>
      )}
      {multi && (
        <div className="age-compare-actions">
          {earliestAge !== null && (
            <button
              type="button"
              className="ws-text-link"
              data-testid="age-jump-earliest"
              onClick={() => select(earliestAge)}
            >
              {t('explore.earliest', { age: earliestAge })}
            </button>
          )}
          <button
            type="button"
            className="ws-text-link"
            data-testid="age-to-table"
            onClick={() => onShowTable(selected)}
          >
            <Table2 aria-hidden="true" size={16} />
            {t('explore.table')}
          </button>
          {!unavailable && (
            <Button
              type="button"
              data-testid={
                selected === earliestAge ? 'age-planner-apply-earliest' : 'age-use-selection'
              }
              aria-disabled={selected === planned}
              onClick={() => onApply(selected)}
            >
              {t(selected === planned ? 'chosen' : 'applyEarliest', { age: selected })}
              {selected !== planned && <ArrowRight size={16} aria-hidden="true" />}
            </Button>
          )}
        </div>
      )}
      {unavailable && <p className="ws-withdrawal-muted">{unavailable}</p>}
    </div>
  )
}
