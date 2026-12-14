import { useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import { spendingAt, type ComparisonResult } from '@/lib/simulation/strategyComparison'
import { differencesByAge } from '@/components/workspace/differencesByAge'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import { YearDifferencePlot } from '@/components/workspace/YearDifferencePlot'
import { StrategyAge } from './StrategyControls'

const measures = {
  p10: 'typicalRangeP10',
  median: 'typicalMedianMonthly',
  p90: 'typicalRangeP90',
} as const
const levels = ['p10', 'median', 'p90'] as const
type Level = (typeof levels)[number]

interface Props {
  currentAge: number
  reference: ComparisonResult
  alternative: ComparisonResult
  age: number | null
  selectAge: (age: number | null) => void
}

/** Compare corresponding percentiles of actual monthly spending. A
 * retirement average uses the engine's summary of each annual series. */
export function StrategySpending({ currentAge, reference, alternative, age, selectAge }: Props) {
  const t = useTranslations('withdrawalPlanner.compare.inspect')
  const money = useMoney()
  const [level, setLevel] = useState<Level>('median')
  const metric = measures[level]
  const { ages, values, changes } = useMemo(() => {
    const ages = Array.from(alternative.years.keys())
    const values = Array.from(alternative.years.values(), (year) => year[metric])
    const changes = differencesByAge(
      ages,
      values,
      Array.from(reference.years.keys()),
      Array.from(reference.years.values(), (year) => year[metric])
    )
    return { ages, values, changes }
  }, [reference, alternative, metric])
  const bars = useYearCursor(ages, age, ages[0], selectAge, 'bars')
  const displayed = bars.dragging ? bars.age : age
  const base = spendingAt(reference, displayed)[metric]
  const proposed = spendingAt(alternative, displayed)[metric]
  const amount = Math.round(proposed) - Math.round(base)
  const currentCash = displayed === null ? undefined : reference.nominal.get(displayed)?.[level]
  const proposedCash = displayed === null ? undefined : alternative.nominal.get(displayed)?.[level]
  const cash =
    currentCash !== undefined && proposedCash !== undefined
      ? {
          base: currentCash,
          proposed: proposedCash,
          difference: Math.round(proposedCash) - Math.round(currentCash),
        }
      : null
  const previous = changes.saved[bars.index]
  const difference = changes.amounts[bars.index]
  const peak = changes.peak
  const select = (value: number | null) => {
    bars.cancel()
    selectAge(value)
  }
  return (
    <section
      className="rule-spending"
      aria-label={t('monthly')}
      data-overview={(displayed === null && bars.preview === null) || undefined}
    >
      <div className="ws-strategy-toolbar">
        <h3>{t('monthly')}</h3>
        <StrategyAge
          currentAge={currentAge}
          testId="strategy-age"
          start={ages[0]}
          end={ages[bars.last]}
          age={displayed}
          onChange={select}
        />
      </div>
      <div className="rule-levels" role="group" aria-label={t('levels')}>
        {levels.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={key === level}
            data-testid={`strategy-measure-${key}`}
            onClick={() => setLevel(key)}
          >
            {t(`measure.${key}`)}
          </button>
        ))}
      </div>
      <table
        className="rule-amounts"
        data-testid="strategy-money"
        aria-label={
          displayed === null
            ? t('averageRow', { level: t(`measure.${level}`) })
            : t('yearRow', { age: displayed, level: t(`measure.${level}`) })
        }
      >
        <thead>
          <tr>
            <th scope="col">{t('basis')}</th>
            <th scope="col">{t('today')}</th>
            <th scope="col">{t('nominal')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t('base')}</th>
            <td data-testid="strategy-base-amount">{money.full(base)}</td>
            {cash ? (
              <td data-testid="strategy-base-nominal">{money.full(cash.base)}</td>
            ) : (
              <td rowSpan={3}>{displayed === null ? t('chooseYear') : t('missing')}</td>
            )}
          </tr>
          <tr>
            <th scope="row">{t('candidate')}</th>
            <td data-testid="strategy-preview-amount">{money.full(proposed)}</td>
            {cash && <td data-testid="strategy-preview-nominal">{money.full(cash.proposed)}</td>}
          </tr>
          <tr>
            <th scope="row">{t('change')}</th>
            <td data-testid="strategy-spending-change" data-sign={Math.sign(amount)}>
              {money.signed(amount)}
            </td>
            {cash && (
              <td data-testid="strategy-change-nominal" data-sign={Math.sign(cash.difference)}>
                {money.signed(cash.difference)}
              </td>
            )}
          </tr>
        </tbody>
      </table>
      <div className="rule-history-title">
        <h4>{t('chart')}</h4>
        {peak !== null ? (
          <button type="button" data-testid="strategy-difference-peak" onClick={() => select(peak)}>
            {t('peak', { age: peak })}
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        ) : (
          <span>{t('same')}</span>
        )}
      </div>
      <YearDifferencePlot
        testId="strategy-difference-plot"
        bars={bars}
        changes={changes}
        label={t('chart')}
        valueText={t('reading', {
          age: bars.age,
          base: previous === null ? '—' : money.full(previous),
          candidate: money.full(values[bars.index]),
          amount: difference === null ? '—' : money.signed(difference),
        })}
      />
      <p className="rule-explainer">
        {t(`meaning.${level}`)} {t('mean')}
      </p>
    </section>
  )
}
