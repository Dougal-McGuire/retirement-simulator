import { mainPension } from '@/lib/insights/ledger'
import { pensionMonthlyAtAge } from '@/lib/simulation/cashFlows'
import type { ReportContent, ReportExpenses } from '@/lib/pdf-generator/reportTypes'

/** Match the bridge and coverage in the simulator. The input amount is
 * the gross total of pensions active at the main pension's start, in the
 * euros each was quoted in. Projected payments still come from the ledger. */
export function reportPension({ expenses, profile }: ReportContent) {
  const { pensionAge } = profile.person
  const cashFlows = expenses.scheduledFlows
  const main = mainPension({ cashFlows, legalRetirementAge: pensionAge })
  if (!main) return null
  return {
    age: main.startAge,
    monthly: pensionMonthlyAtAge(cashFlows, main.startAge, pensionAge).total,
  }
}

/**
 * The plan keeps its pension(s) but every one is switched off: no pension is
 * in any figure of the report, so no sentence may describe one as paid or
 * taxed. False when a pension counts, and for plans without any pension
 * (or payloads from before flow switches), whose copy is unchanged.
 */
export function allPensionsSwitchedOff(
  expenses: Pick<ReportExpenses, 'scheduledFlows' | 'switchedOffFlows'>
): boolean {
  const off = (expenses.switchedOffFlows ?? []).some((flow) => flow.kind === 'pension')
  const on = expenses.scheduledFlows.some((flow) => flow.kind === 'pension')
  return off && !on
}
