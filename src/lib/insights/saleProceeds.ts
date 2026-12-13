import type { AnnualCashFlow } from '@/types'

export interface SaleProceeds {
  gross: number
  tax: number
  net: number
}

/** Mean annual proceeds, before any division or rounding for display.
 * The ledger already includes tax in the amount sold. Other income and
 * the median spending line are separate measures. */
export function saleProceeds(
  flow: Pick<AnnualCashFlow, 'portfolioWithdrawal' | 'capitalGainsTax'> | undefined
): SaleProceeds | null {
  if (!flow) return null
  const { portfolioWithdrawal: gross, capitalGainsTax: tax } = flow
  if (!Number.isFinite(gross) || !Number.isFinite(tax)) return null
  return { gross, tax, net: gross - tax }
}
