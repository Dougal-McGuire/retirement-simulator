import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { buildFanGeometry, FAN_H, FAN_W } from '@/components/simulation-compact/fanGeometry'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import { useMoney } from '@/lib/hooks/useMoney'
import type { ComparisonResult } from '@/lib/simulation/strategyComparison'
import { WITHDRAWAL_STRATEGIES, type WithdrawalStrategy } from '@/types'

type Results = Partial<Record<WithdrawalStrategy, ComparisonResult>>

/** One scale for all five rules, including their ranges. The year order
 * comes from the same simulation ages used by the numeric comparison. */
function seriesFor(outcomes: Results) {
  const values = WITHDRAWAL_STRATEGIES.flatMap((rule) => {
    const row = outcomes[rule]
    if (!row) return []
    const years = Array.from(row.years.values())
    return [
      {
        rule,
        low: years.map((y) => y.typicalRangeP10),
        median: years.map((y) => y.typicalMedianMonthly),
        high: years.map((y) => y.typicalRangeP90),
      },
    ]
  })
  const ages = Array.from(outcomes[WITHDRAWAL_STRATEGIES[0]]?.years.keys() ?? [])
  const geometry = buildFanGeometry(
    ages,
    values.map((v) => v.high)
  )
  const lines = new Map(
    values.map(({ rule, low, median, high }) => [
      rule,
      {
        line: geometry.line(median),
        band: geometry.band(low, high),
        tops: median.map((v) => (geometry.y(v) / FAN_H) * 100 + '%'),
      },
    ])
  )
  return { ages, geometry, lines }
}

/** Shared pointer and keyboard state. Moving across a chart previews the
 * same age in every row. Selecting it also updates the age picker. */
export function useStrategyHistory(
  outcomes: Results | null,
  active: WithdrawalStrategy,
  selectedAge: number | null,
  select: (age: number | null) => void
) {
  const t = useTranslations('withdrawalPlanner.compare')
  const labels = useTranslations('parameterControls.fields.withdrawalStrategy.options')
  const money = useMoney()
  const series = useMemo(() => (outcomes ? seriesFor(outcomes) : null), [outcomes])
  const ages = series?.ages.length ? series.ages : [selectedAge ?? 0]
  const reader = useYearCursor(ages, selectedAge, ages[0], select)
  if (!series || ages.length < 2 || !outcomes) return null
  const age = ages[reader.cursor]
  const amounts = WITHDRAWAL_STRATEGIES.map((rule) => {
    const amount = outcomes[rule]?.years.get(reader.age)?.typicalMedianMonthly
    return amount === undefined ? '' : labels(`${rule}.label`) + ', ' + money.full(amount)
  })
  return {
    ...series,
    reader,
    age,
    left: series.geometry.agePct(age),
    reference: series.lines.get(active)?.line,
    valueText: [t('age', { age: reader.age }), ...amounts].join('. '),
  }
}

type History = NonNullable<ReturnType<typeof useStrategyHistory>>

export function StrategyAxis({ history }: { history: History }) {
  const { ages, reader, left, age } = history
  const t = useTranslations('withdrawalPlanner.compare')
  return (
    <div className="ws-strategy-axis">
      <span className="sr-only">
        {t('historyAxis', { start: ages[0], end: ages[reader.last] })}
      </span>
      <span aria-hidden="true" data-endpoint={reader.cursor / reader.last < 0.18 || undefined}>
        {ages[0]}
      </span>
      <span className="ws-strategy-tick" aria-hidden="true" style={{ left }}>
        {age}
      </span>
      <span aria-hidden="true" data-endpoint={reader.cursor / reader.last > 0.82 || undefined}>
        {ages[reader.last]}
      </span>
    </div>
  )
}

/** Each row is a pointer surface for the same year slider. There's one
 * keyboard stop, announcing the five medians in table order. */
export function StrategySeries({
  history,
  rule,
  active,
}: {
  history: History
  rule: WithdrawalStrategy
  active: boolean
}) {
  const t = useTranslations('withdrawalPlanner.compare')
  const { ages, reader, age, left, reference, lines, valueText } = history
  const series = lines.get(rule)
  if (!series) return null
  const keyboard = rule === WITHDRAWAL_STRATEGIES[0]
  return (
    <div
      className="ws-strategy-series"
      data-testid="strategy-series"
      data-age={age}
      {...reader.events}
      {...(keyboard
        ? {
            role: 'slider',
            tabIndex: 0,
            'aria-label': t('historySlider'),
            'aria-valuemin': ages[0],
            'aria-valuemax': ages[reader.last],
            'aria-valuenow': reader.age,
            'aria-valuetext': valueText,
          }
        : { 'aria-hidden': true })}
    >
      <svg viewBox={`0 0 ${FAN_W} ${FAN_H}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={series.band} className="ws-strategy-band" />
        {!active && (
          <path
            d={reference}
            data-testid="strategy-reference-line"
            vectorEffect="non-scaling-stroke"
            className="ws-strategy-reference"
          />
        )}
        <path d={series.line} vectorEffect="non-scaling-stroke" className="ws-strategy-line" />
      </svg>
      <span className="ws-strategy-cursor" style={{ left }} aria-hidden="true">
        <i style={{ top: series.tops[reader.cursor] }} />
      </span>
    </div>
  )
}
