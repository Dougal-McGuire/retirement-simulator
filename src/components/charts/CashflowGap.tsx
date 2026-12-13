import { ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ShortfallDetails } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'

interface Props {
  details: ShortfallDetails | undefined
  age: number
  real: boolean
}

/** The ledger averages over every path. This reading is conditional on
 * a funding gap at this age, independent of gaps in any other year. */
export function CashflowGap({ details, age, real }: Props) {
  const t = useTranslations('cashflowSankey.yearGap')
  const money = useMoney()
  const year = details?.funding.byAge?.[age]
  const gap = real ? year?.meanMonthlyGapReal : year?.meanMonthlyGapNominal
  if (!details || !year || gap === undefined || !Number.isFinite(gap) || gap <= 0) return null
  const { paths } = details
  const count = year.affectedPaths
  if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(paths) || count > paths)
    return null

  return (
    <details className="cf-gap" data-testid="cashflow-gap">
      <summary>
        <ChevronRight size={16} aria-hidden="true" />
        <span data-testid="cashflow-gap-count">{t('affected', { count, paths })}</span>
        <span>
          {t.rich('monthly', {
            amount: money.withCents(gap),
            money: (label) => <strong data-testid="cashflow-gap-month">{label}</strong>,
          })}
        </span>
      </summary>
      <p>{t('explain', { age, paths })}</p>
    </details>
  )
}
