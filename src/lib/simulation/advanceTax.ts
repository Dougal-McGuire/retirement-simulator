import type { SimulationParams } from '@/types'

/**
 * Vorabpauschale (§ 18 InvStG): the yearly minimum taxable amount of a fund
 * that pays out little or nothing.
 *
 *   amount = min(the year's gain, opening value × Basiszins × 70 %)
 *
 * It counts as received on the first working day of the following year, so it
 * uses that year's Sparerpauschbetrag, and it is deducted from the gain when
 * the units are sold (§ 19 InvStG). It therefore brings tax forward rather
 * than adding a new one, and an allowance that would lapse in a working year
 * shelters part of the gain for good.
 */

/** Share of the Basiszins that makes up the Basisertrag. */
export const ADVANCE_RETURN_SHARE = 0.7

/** Highest Basiszins a plan can hold. */
export const MAX_ADVANCE_TAX_BASE_RATE = 0.1

/** Latest rate published by the Federal Ministry of Finance (13 January 2026). */
export const LATEST_BASE_RATE = { year: 2026, rate: 0.032 } as const

/** Last year's Vorabpauschale on the units still held at its end. */
export function advanceAmount(
  openingValue: number,
  gain: number,
  baseRate: number,
  keptShare = 1
): number {
  const base = openingValue * Math.max(0, baseRate) * ADVANCE_RETURN_SHARE
  return Math.max(0, Math.min(base, gain)) * keptShare
}

/** What a year with enough growth costs on today's portfolio, before any sale. */
export function advanceTaxToday(
  params: Pick<
    SimulationParams,
    'currentAssets' | 'advanceTaxBaseRate' | 'equityFundExemption' | 'capitalGainsTax'
  >,
  allowance: number
): { amount: number; tax: number } {
  const amount = advanceAmount(params.currentAssets, Infinity, params.advanceTaxBaseRate)
  const taxable = Math.max(0, amount * (1 - params.equityFundExemption) - allowance)
  return { amount, tax: (taxable * params.capitalGainsTax) / 100 }
}
