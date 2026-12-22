import type { SimulationParams } from '@/types'

/** What a year's average return leaves after costs and price rises, before tax. */
export function expectedRealReturn(
  params: Pick<SimulationParams, 'averageROI' | 'averageInflation'> & { annualCostRate?: number }
): number {
  const { averageROI, averageInflation, annualCostRate = 0 } = params
  return ((1 + averageROI) * (1 - annualCostRate)) / (1 + averageInflation) - 1
}
