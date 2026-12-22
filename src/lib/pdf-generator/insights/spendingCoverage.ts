import type { ShortfallDetails, ShortfallSummary } from '@/types'
import {
  budgetBreakdown,
  dependableSpending,
  startingBudgetOutcome,
} from '@/lib/simulation/budgetBreakdown'
import type { ReportLocale } from '../reportTypes'
import { fmtMonthlyGap, fmtNumber } from '../formatters'

interface CoverageOptions {
  details?: ShortfallDetails
  minimum: number
  runs: number
  endAge: number
  locale: ReportLocale
}

function validSummary(summary: ShortfallSummary, paths: number) {
  const { affectedPaths, atHorizon } = summary
  return (
    Number.isSafeInteger(affectedPaths) &&
    Number.isSafeInteger(atHorizon) &&
    atHorizon >= 0 &&
    atHorizon <= affectedPaths &&
    affectedPaths <= paths
  )
}

/** Counts refer to actual paths. The success rate can also include a
 * bequest, and the two spending tests can fail in different paths. */
export function reportCoverage({ details, minimum, runs, endAge, locale }: CoverageOptions) {
  if (!details || !Number.isSafeInteger(runs) || runs < 1 || runs !== details.paths) return null
  const { funding, lifestyle } = details
  if (!validSummary(funding, runs)) return null

  const de = locale === 'de'
  const language = de ? 'de-DE' : 'en-US'
  const number = (value: number) => fmtNumber(value, { locale: language })
  const title = de ? `Deckung bis Alter ${endAge}` : `Spending through age ${endAge}`
  const row = (label: string, count: number) => ({
    label,
    count: de ? `${number(count)} von ${number(runs)}` : `${number(count)} of ${number(runs)}`,
    fraction: count / runs,
  })
  // A flexible rule can succeed on a fraction of the budget. Say what is left.
  const spending = dependableSpending(details, minimum)
  const kept = spending && fmtMonthlyGap(spending.amount, language)
  const dependable =
    spending && !spending.met
      ? de
        ? `In 9 von 10 Verläufen blieben in jedem Rentenjahr mindestens ${kept} im Monat für den Alltag.`
        : `In 9 of 10 paths, at least ${kept} a month was left for everyday spending in every retirement year.`
      : null
  const rows = [row(de ? 'Ausgaben gedeckt' : 'Spending funded', runs - funding.affectedPaths)]

  if (!lifestyle || !(minimum > 0)) {
    const affected = number(funding.affectedPaths)
    const last = number(funding.atHorizon)
    const years = funding.medianAffectedYears
    const duration =
      funding.affectedPaths > 0 && years !== null && Number.isFinite(years) && years > 0
        ? {
            label: de ? 'Jahre mit Lücke (Median)' : 'Years with a gap (median)',
            value: fmtNumber(years, { locale: language, maximumFractionDigits: 1 }),
          }
        : null
    const one = funding.affectedPaths === 1
    const all = funding.atHorizon === funding.affectedPaths
    let note
    if (funding.affectedPaths === 0) {
      note = de
        ? 'In allen Verläufen waren jedes Jahr mindestens 99 % der geplanten Ausgaben gedeckt.'
        : 'Every path funded at least 99% of planned spending in every year.'
    } else if (de) {
      const ending =
        funding.atHorizon === 0
          ? `Mit ${endAge} gab es in keinem Verlauf eine Lücke.`
          : all
            ? `Mit ${endAge} ${one ? 'war dieser Verlauf' : 'waren alle diese Verläufe'} betroffen.`
            : `Mit ${endAge} betraf das ${last} davon.`
      note = `In ${affected} ${one ? 'Verlauf' : 'Verläufen'} fehlte mindestens einmal mehr als 1 % der Jahresausgaben. ${ending}`
    } else {
      const ending =
        funding.atHorizon === 0
          ? `At age ${endAge}, no path had a funding gap.`
          : all
            ? `${one ? 'That path had' : 'All these paths had'} a gap at age ${endAge}.`
            : `At age ${endAge} this affected ${last} of them.`
      note = `In ${affected} ${one ? 'path' : 'paths'}, more than 1% of planned spending went unpaid in at least one year. ${ending}`
    }
    // No minimum has been assumed. Keep the engine's full precision,
    // including the path intersection, even in a nominal report.
    const start = minimum === 0 && !lifestyle ? startingBudgetOutcome(details) : null
    let reference = null
    if (start?.breakdown && validSummary(start, runs)) {
      rows.push(row(de ? 'Startbudget erreicht' : 'Starting budget met', start.held))
      const amount = fmtMonthlyGap(start.target, language)
      const missed = start.breakdown.fundedBelow
      const count = number(missed)
      const label = de
        ? `Das Startbudget für den Alltag beträgt monatlich ${amount} in heutigen Euro. Für jedes Rentenjahr zählt der ungerundete Betrag.`
        : `The starting budget for everyday spending is ${amount} a month in today’s euros. Each retirement year is checked against the unrounded amount.`
      const overlap =
        missed === 0
          ? ''
          : de
            ? ` In ${count} ${missed === 1 ? 'Verlauf' : 'Verläufen'} waren alle Planjahre gedeckt, doch nach Sonderausgaben blieb zeitweise weniger als das Startbudget.`
            : ` In ${count} ${missed === 1 ? 'path' : 'paths'}, spending was funded every year but the amount left after scheduled expenses fell below that budget.`
      reference = [label + overlap, dependable].filter(Boolean).join(' ')
    }
    return { title, rows, note, gap: null, duration, reference }
  }

  const counts = budgetBreakdown(details)
  if (!counts || !validSummary(lifestyle, runs)) return null
  rows.push(
    row(de ? 'Monatsminimum erreicht' : 'Monthly minimum met', runs - lifestyle.affectedPaths)
  )
  const n = number(counts.fundedBelow)
  const note = de
    ? lifestyle.affectedPaths === 0
      ? 'Das Monatsminimum für den Alltag wurde in jedem Rentenjahr aller Verläufe erreicht.'
      : counts.fundedBelow === 0
        ? 'Alle Verläufe unter dem Monatsminimum hatten auch mindestens eine Ausgabenlücke.'
        : `In ${n} ${counts.fundedBelow === 1 ? 'Verlauf' : 'Verläufen'} waren alle Planjahre gedeckt, doch im Ruhestand blieb nach Sonderausgaben zeitweise weniger als das Monatsminimum.`
    : lifestyle.affectedPaths === 0
      ? 'Every path met the monthly minimum for everyday spending in every retirement year.'
      : counts.fundedBelow === 0
        ? 'Every path below the monthly minimum also had at least one funding gap.'
        : `In ${n} ${counts.fundedBelow === 1 ? 'path' : 'paths'}, spending was funded every year but the monthly amount left after scheduled expenses fell below the minimum in retirement.`

  const value = lifestyle.medianMonthlyGapReal
  let gap = null
  if (lifestyle.affectedPaths > 0 && value !== null && Number.isFinite(value) && value > 0) {
    const amount = fmtMonthlyGap(value, language)
    gap = de
      ? `Monatlich fehlten ${amount} in heutigen Euro (Median der betroffenen Verläufe, je Verlauf im Schnitt über die Jahre unter dem Minimum).`
      : `The monthly gap was ${amount} in today’s euros (median across affected paths, averaging only years below the minimum in each path).`
  }
  return { title, rows, note, gap, duration: null, reference: dependable }
}
