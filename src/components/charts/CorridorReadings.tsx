import { useTranslations } from 'next-intl'
import type { SpendingCorridorPoint } from '@/lib/simulation/spendingCorridor'
import { useMoney } from '@/lib/hooks/useMoney'
import type { CorridorRate } from './corridorPlot'

type Measure = 'low' | 'median' | 'high' | 'rate' | 'floor' | 'ceiling' | 'income' | 'portfolio'

export interface CorridorColumn {
  key: Measure
  label: string
  short: string
  value: (point: SpendingCorridorPoint) => string
}

/** One set of values for the year reader, pointer preview and annual table.
 * The funding split is based on means and stays separate from the median. */
export function useCorridorColumns(
  points: SpendingCorridorPoint[],
  rate: CorridorRate,
  hasFloor: boolean,
  hasCeiling: boolean
) {
  const t = useTranslations('withdrawalPlanner.corridor')
  const spending = useTranslations('spendingChart.legend')
  const money = useMoney()
  const amount =
    (key: keyof Omit<SpendingCorridorPoint, 'sale'>) => (point: SpendingCorridorPoint) => {
      const value = point[key]
      return value == null ? '—' : money.full(value)
    }
  const main: CorridorColumn[] = [
    { key: 'low', label: t('tooltip.p10'), short: t('tooltip.p10'), value: amount('spending_p10') },
    {
      key: 'median',
      label: t('tooltip.median'),
      short: t('tooltip.median'),
      value: amount('spending_p50'),
    },
    {
      key: 'high',
      label: t('tooltip.p90'),
      short: t('tooltip.p90'),
      value: amount('spending_p90'),
    },
  ]
  const detail: CorridorColumn[] = []
  if (hasFloor)
    detail.push({
      key: 'floor',
      label: t('legend.floor'),
      short: t('reader.floor'),
      value: amount('floor'),
    })
  if (hasCeiling)
    detail.push({
      key: 'ceiling',
      label: t('legend.ceiling'),
      short: t('reader.ceiling'),
      value: amount('ceiling'),
    })
  if (points.some((p) => p.fundedByIncome != null && p.fundedByPortfolio != null)) {
    detail.push(
      {
        key: 'income',
        label: t('legend.fromIncome'),
        short: t('reader.income'),
        value: amount('fundedByIncome'),
      },
      {
        key: 'portfolio',
        label: t('legend.fromPortfolio'),
        short: t('reader.portfolio'),
        value: amount('fundedByPortfolio'),
      }
    )
  }
  const rates: CorridorColumn[] = []
  if (points.some((point) => point[rate] != null))
    rates.push({
      key: 'rate',
      label: spending(rate === 'ruleWithdrawalRate' ? 'ruleWithdrawalRate' : 'meanWithdrawalRate'),
      short: t(rate === 'ruleWithdrawalRate' ? 'reader.rate' : 'reader.gross'),
      value: (point) => (point[rate] == null ? '—' : money.percent(point[rate], 1)),
    })
  return { primary: [...main, ...rates], detail, all: [...main, ...detail, ...rates] }
}

export function CorridorReadings({
  columns,
  point,
  preview = false,
}: {
  columns: CorridorColumn[]
  point: SpendingCorridorPoint
  preview?: boolean
}) {
  if (!columns.length) return null
  return (
    <dl className="ws-corridor-values">
      {columns.map(({ key, short, label, value }) => (
        <div key={key} data-series={key}>
          <dt title={label}>
            {preview || short === label ? (
              label
            ) : (
              <>
                <span aria-hidden="true">{short}</span>
                <span className="sr-only">{label}</span>
              </>
            )}
          </dt>
          <dd className="ds-num" data-testid={preview ? undefined : `corridor-${key}`}>
            {value(point)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
