'use client'

import { useTranslations } from 'next-intl'
import type { SimulationResults } from '@/types'
import { InfoTip } from '@/components/ui/info-tip'
import { YearCashflowLink } from '@/components/workspace/YearStepper'
import { useMoney } from '@/lib/hooks/useMoney'
import { saleProceeds } from '@/lib/insights/saleProceeds'
import { ledgerRows } from '@/lib/insights/ledger'
import type { StrategyOutcomeMetrics } from '@/lib/simulation/spendingCorridor'

interface Props {
  results: SimulationResults
  metrics: StrategyOutcomeMetrics
  displayReal: boolean
}

/** The strategy metrics are monthly in today's money. The first sale is
 * an annual ledger entry, follows the display switch and can be earlier. A
 * year that only pays the tax on a Vorabpauschale is not a first sale. */
export function WithdrawalBreakdown({ results, metrics, displayReal }: Props) {
  const t = useTranslations('withdrawalPlanner')
  const money = useMoney()
  const unit = displayReal ? 'real' : 'nominal'
  const ledger = ledgerRows(results, unit)
  const index =
    ledger?.findIndex((row) =>
      row.advanceTax === undefined
        ? row.portfolioWithdrawal > 0
        : row.portfolioWithdrawal - row.capitalGainsTax > 0.005
    ) ?? -1
  const sale = ledger?.[index]
  const age = results.ages[index]
  const proceeds = saleProceeds(sale)
  const amounts =
    proceeds && sale && sale.realizedGain !== undefined && age !== undefined
      ? {
          gross: money.full(proceeds.gross),
          gain: money.full(sale.realizedGain),
          tax: money.full(proceeds.tax),
          net: money.full(proceeds.net),
          advance: sale.advanceTax && sale.advanceTax >= 0.5 ? money.full(sale.advanceTax) : null,
        }
      : null
  return (
    <>
      {metrics.typicalRangeP90 > 0 && (
        <section className="ws-withdrawal-breakdown" data-testid="withdrawal-income-range">
          <header>
            <h4 className="ws-withdrawal-h3">{t('breakdown.spending')}</h4>
            <p className="ws-withdrawal-muted">{t('breakdown.average')}</p>
          </header>
          <dl>
            {(
              [
                ['low', metrics.typicalRangeP10],
                ['median', metrics.typicalMedianMonthly],
                ['high', metrics.typicalRangeP90],
              ] as const
            ).map(([key, amount]) => (
              <div key={key} data-emphasis={key === 'median' || undefined}>
                <dt>{t(`breakdown.${key}`)}</dt>
                <dd>{money.full(Math.round(amount))}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {amounts && (
        <section className="ws-withdrawal-breakdown" data-testid="first-sale-tax">
          <header>
            <div>
              <h4 className="ws-withdrawal-h3">{t('breakdown.first', { age })}</h4>
              <p className="ws-withdrawal-muted">
                {t('breakdown.annual', { unit })}
                <InfoTip label={t('saleMethodLabel')} content={t('saleMethod')} side="bottom" />
              </p>
            </div>
            <YearCashflowLink age={age} testId="first-sale-cashflow" />
          </header>
          <dl>
            {(['gross', 'gain', 'tax', 'advance', 'net'] as const).map(
              (key) =>
                amounts[key] && (
                  <div key={key} data-emphasis={key === 'net' || undefined}>
                    <dt>{t(`breakdown.${key}`)}</dt>
                    <dd data-testid={`sale-${key}`}>{amounts[key]}</dd>
                  </div>
                )
            )}
          </dl>
          <details>
            <summary>{t('breakdown.explain')}</summary>
            <p className="ws-withdrawal-muted">
              {t('firstSale', {
                age,
                unit,
                gross: amounts.gross,
                gain: amounts.gain,
                tax: amounts.tax,
                net: amounts.net,
              })}
            </p>
          </details>
        </section>
      )}
    </>
  )
}
