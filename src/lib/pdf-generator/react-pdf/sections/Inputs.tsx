import { View, Text } from '@react-pdf/renderer'
import { styles, tokens } from '../styles'
import { yearForAge } from '@/lib/simulation/cashFlows'
import { SpendingCoverage } from './SpendingCoverage'
import { SectionHeader, Table, TableRow, TableCell } from '../primitives'
import type { ReportContent } from '@/lib/pdf-generator/reportTypes'
import { allPensionsSwitchedOff, reportPension } from '@/lib/pdf-generator/pensionSwitch'
import { fmtCurrency, fmtNumber, fmtInputRate } from '@/lib/pdf-generator/formatters'
import {
  withdrawalStrategyLabel,
  withdrawalStrategyRows,
} from '@/lib/pdf-generator/withdrawalStrategy'
import { buildEuroUnitCopy } from '@/lib/pdf-generator/euroUnitCopy'

interface InputsProps {
  content: ReportContent
  sectionNumber?: string
}

export function Inputs({ content, sectionNumber = '02' }: InputsProps) {
  const { profile, assumptions, expenses, finances, simulation } = content
  const locale = content.locale === 'en' ? 'en-US' : 'de-DE'
  const isGerman = content.locale !== 'en'

  const baseSpend = expenses.monthlyTotal * 12 + expenses.annualTotal
  // Every pension switched off: none is described as paid or taxed.
  const pensionsOff = allPensionsSwitchedOff(expenses)
  const pension = reportPension(content)
  const strategyLabel = withdrawalStrategyLabel(assumptions.withdrawalStrategy, isGerman)

  const { person } = profile
  // The plan starts in the year shown in the report header, including in
  // a historical run. The start dates of the market samples are unrelated.
  const baseYear = new Date(content.metadata.generatedAt).getFullYear()
  const yearsToRetirement = person.retireAge - person.currentAge
  const timelineRows = [
    {
      label: isGerman ? 'Aktuelles Alter' : 'Current Age',
      value: person.currentAge,
      note: isGerman ? 'Planbeginn' : 'Plan starts',
    },
    {
      label: isGerman ? 'Ruhestand geplant' : 'Retirement Age',
      value: person.retireAge,
      note: isGerman
        ? yearsToRetirement === 1
          ? 'in 1 Jahr'
          : `in ${yearsToRetirement} Jahren`
        : yearsToRetirement === 1
          ? 'in 1 year'
          : `in ${yearsToRetirement} years`,
    },
    {
      label: isGerman ? 'Rentenbeginn' : 'Pension start',
      value: pension?.age,
      note: pensionsOff
        ? isGerman
          ? 'Rente ausgeschaltet'
          : 'Pension switched off'
        : !pension
          ? isGerman
            ? 'Keine Rente eingeplant'
            : 'No pension included'
          : isGerman
            ? `Regelalter ${person.pensionAge}`
            : `Statutory age ${person.pensionAge}`,
    },
    {
      label: isGerman ? 'Planungsende' : 'Planning Horizon',
      value: person.horizonAge,
      note: isGerman
        ? `${simulation.horizonYears} Jahre gesamt`
        : `${simulation.horizonYears} years total`,
    },
  ]

  const marketRows: Array<{ label: string; value: string }> = [
    {
      label: isGerman ? 'Erwartete Rendite p.a.' : 'Expected Return p.a.',
      value: fmtInputRate(assumptions.expectedReturn, 1, locale),
    },
    {
      label: isGerman ? 'Renditevolatilität' : 'Return Volatility',
      value: fmtInputRate(assumptions.returnVolatility, 1, locale),
    },
    {
      label: isGerman ? 'Inflation p.a.' : 'Inflation p.a.',
      value: fmtInputRate(assumptions.inflation, 1, locale),
    },
    {
      label: isGerman ? 'Inflationsvolatilität' : 'Inflation Volatility',
      value: fmtInputRate(assumptions.inflationVolatility, 1, locale),
    },
    {
      label: isGerman ? 'Abgeltungsteuer' : 'Capital Gains Tax',
      value: fmtInputRate(assumptions.capitalGainsTax / 100, 1, locale),
    },
    {
      label: isGerman ? 'Entnahmestrategie' : 'Withdrawal Strategy',
      value: strategyLabel,
    },
  ]

  if (assumptions.annualCostRate > 0) {
    marketRows.splice(2, 0, {
      label: isGerman ? 'Fonds- und Depotkosten p.a.' : 'Fund and custody costs p.a.',
      value: fmtInputRate(assumptions.annualCostRate, 2, locale),
    })
  }

  // German tax detail, only when the plan actually uses it — a report for a
  // plan run on the neutral defaults should not sprout four zero rows.
  if (assumptions.taxAllowance > 0) {
    marketRows.push({
      label: isGerman ? 'Sparerpauschbetrag' : 'Tax-free allowance (Sparerpauschbetrag)',
      // A comma, not brackets: the narrow value column breaks the line after
      // the amount, and a bracketed word was torn apart there ("(-" / "einzel…").
      value: `${fmtCurrency(assumptions.taxAllowance, locale)}, ${
        assumptions.householdType === 'couple'
          ? isGerman
            ? 'zusammenveranlagt'
            : 'jointly assessed'
          : isGerman
            ? 'einzelveranlagt'
            : 'single'
      }`,
    })
  }
  if (assumptions.equityFundExemption > 0) {
    marketRows.push({
      label: isGerman ? 'Teilfreistellung' : 'Partial exemption (Teilfreistellung)',
      value: fmtInputRate(assumptions.equityFundExemption, 0, locale),
    })
  }
  if (assumptions.advanceTaxBaseRate > 0) {
    marketRows.push({
      label: isGerman ? 'Basiszins der Vorabpauschale' : 'Base rate of the Vorabpauschale',
      value: fmtInputRate(assumptions.advanceTaxBaseRate, 2, locale),
    })
  }
  if (pension && assumptions.pensionTaxablePortion > 0 && assumptions.pensionTaxRate > 0) {
    marketRows.push({
      label: isGerman ? 'Rentenbesteuerung' : 'Pension taxation',
      value: `${fmtInputRate(assumptions.pensionTaxablePortion, 0, locale)} ${
        isGerman ? 'Besteuerungsanteil' : 'taxable'
      } × ${fmtInputRate(assumptions.pensionTaxRate, 0, locale)}`,
    })
  }
  if (assumptions.legacyTargetReal > 0) {
    marketRows.push({
      label: isGerman ? 'Nachlassziel (heutige Kaufkraft)' : "Legacy goal (today's euros)",
      value: fmtCurrency(assumptions.legacyTargetReal, locale, { cents: 'auto' }),
    })
  }
  if (assumptions.lifestyleFloorMonthlyReal > 0) {
    marketRows.push({
      label: isGerman ? 'Monatsminimum für den Alltag' : 'Monthly lifestyle minimum',
      value: `${fmtCurrency(assumptions.lifestyleFloorMonthlyReal, locale, { cents: 'auto' })}${isGerman ? '/Mon.' : '/mo'}`,
    })
  }

  // Only the parameters this strategy actually reads — see `withdrawalStrategy`.
  marketRows.push(...withdrawalStrategyRows(assumptions, locale, isGerman))

  /**
   * The phases of the plan as the engine booked them: per phase, the mean
   * yearly income and the mean yearly flow into or out of the portfolio, in
   * the report's unit. This used to be arithmetic on the inputs ("budget minus
   * gross pension"), which showed −2,900 € a year for a phase in which the
   * simulation withdrew ten times that. Without a ledger the table is left
   * out.
   */
  const unitCopy = buildEuroUnitCopy(content.units, content.locale)
  const phases = content.ledger?.phases
  const meanOfRuns =
    simulation.marketModel === 'historical'
      ? isGerman
        ? 'Mittel der Startjahre'
        : 'mean across start years'
      : isGerman
        ? 'Mittel der Läufe'
        : 'mean across runs'
  const signed = (value: number) =>
    `${value >= 0 ? '+' : '−'}${fmtCurrency(Math.abs(value), locale)}`
  const span = (phase: { firstAge: number; lastAge: number }) =>
    phase.firstAge === phase.lastAge ? `${phase.firstAge}` : `${phase.firstAge}–${phase.lastAge}`
  const incomeNote = (incomeGross: number, none: string) =>
    incomeGross >= 0.5
      ? isGerman
        ? `Einnahmen ${fmtCurrency(incomeGross, locale)} brutto`
        : `income ${fmtCurrency(incomeGross, locale)} gross`
      : none
  const phaseRows: Array<{ phase: string; ages: string; income: string; flow: string }> = []
  if (phases?.accumulation) {
    phaseRows.push({
      phase: isGerman ? 'Ansparphase' : 'Accumulation',
      ages: span(phases.accumulation),
      income: isGerman ? 'Erwerbseinkommen (Sparleistung)' : 'Employment income (savings)',
      flow: signed(phases.accumulation.netPortfolioFlow),
    })
  }
  if (phases?.bridge) {
    phaseRows.push({
      phase: isGerman ? 'Überbrückung' : 'Bridge',
      ages: span(phases.bridge),
      income: incomeNote(
        phases.bridge.incomeGross,
        isGerman ? 'noch keine Rente' : 'no pension yet'
      ),
      flow: signed(phases.bridge.netPortfolioFlow),
    })
  }
  if (phases?.pension) {
    phaseRows.push({
      phase: !pension
        ? isGerman
          ? 'Ruhestand'
          : 'Retirement'
        : isGerman
          ? 'Rentenphase'
          : 'Pension phase',
      ages: span(phases.pension),
      income: incomeNote(
        phases.pension.incomeGross,
        !pension
          ? isGerman
            ? 'keine Rente berücksichtigt'
            : 'no pension included'
          : isGerman
            ? 'keine Einnahmen'
            : 'no income'
      ),
      flow: signed(phases.pension.netPortfolioFlow),
    })
  }

  return (
    <View>
      <SectionHeader
        number={sectionNumber}
        overline={isGerman ? 'Eingaben' : 'Inputs'}
        title={isGerman ? 'Planungsannahmen' : 'Planning Assumptions'}
        lead={
          isGerman
            ? simulation.marketModel === 'historical'
              ? `Die Rechnung verwendet die historischen Renditen und Inflationsraten von ${simulation.historicalFirstYear} bis ${simulation.historicalLastYear}. Die Annahmen zu Rendite und Inflation in der Tabelle haben hier keinen Einfluss.`
              : `Für Ihren Plan wurden ${fmtNumber(simulation.effectiveRuns, { locale })} Marktverläufe mit der Monte-Carlo-Methode simuliert.`
            : simulation.marketModel === 'historical'
              ? `The calculation uses recorded returns and inflation from ${simulation.historicalFirstYear} to ${simulation.historicalLastYear}. The assumptions for returns and inflation in the table have no effect here.`
              : `Your plan was tested across ${fmtNumber(simulation.effectiveRuns, { locale })} simulated market paths using the Monte Carlo method.`
        }
      />

      {/* Financial position KPIs */}
      <View style={{ flexDirection: 'row', marginBottom: 12 }}>
        <View style={[styles.card, { flex: 1, marginRight: 10, marginBottom: 0 }]} wrap={false}>
          <Text style={styles.kpiLabel}>{isGerman ? 'Aktuelles Vermögen' : 'Current Assets'}</Text>
          <Text style={styles.kpiValue}>{fmtCurrency(finances.currentAssets, locale)}</Text>
          <Text style={styles.kpiDescription}>
            {isGerman ? 'Investierbares Kapital heute' : 'Investable capital today'}
          </Text>
        </View>
        <View style={[styles.card, { flex: 1, marginRight: 10, marginBottom: 0 }]} wrap={false}>
          <Text style={styles.kpiLabel}>
            {isGerman ? 'Jährliche Sparleistung' : 'Annual Savings'}
          </Text>
          <Text style={styles.kpiValue}>{fmtCurrency(finances.annualSavings, locale)}</Text>
          <Text style={styles.kpiDescription}>
            {isGerman ? 'Bis zum Ruhestand investiert' : 'Invested until retirement'}
          </Text>
        </View>
        <View style={[styles.card, { flex: 1, marginBottom: 0 }]} wrap={false}>
          <Text style={styles.kpiLabel}>
            {isGerman ? 'Jährlicher Bedarf' : 'Annual Spending Need'}
          </Text>
          <Text style={styles.kpiValue}>{fmtCurrency(baseSpend, locale)}</Text>
          <Text style={styles.kpiDescription}>
            {isGerman ? 'Monatliche + jährliche Ausgaben' : 'Monthly + annual expenses'}
          </Text>
        </View>
      </View>

      {/* Timeline / market assumptions */}
      <View style={{ flexDirection: 'row', marginBottom: 12 }}>
        <View style={[styles.card, { width: '48%', marginRight: 10, marginBottom: 0 }]}>
          <Text style={styles.cardTitle}>{isGerman ? 'Zeithorizont' : 'Timeline'}</Text>
          <Table>
            <TableRow header>
              <TableCell header width="40%">
                {isGerman ? 'Ereignis' : 'Milestone'}
              </TableCell>
              <TableCell header width="14%" align="right">
                {isGerman ? 'Alter' : 'Age'}
              </TableCell>
              <TableCell header width="46%" align="right">
                {isGerman ? 'Jahr und Hinweis' : 'Year and note'}
              </TableCell>
            </TableRow>
            {timelineRows.map((row, index) => (
              <TableRow key={row.label} alt={index % 2 === 1}>
                <TableCell width="40%">{row.label}</TableCell>
                <TableCell width="14%" align="right">
                  <Text style={{ fontWeight: 600, color: tokens.colors.ink[900] }}>
                    {row.value === undefined ? '–' : fmtNumber(row.value, { locale })}
                  </Text>
                </TableCell>
                <TableCell width="46%" align="right">
                  <Text style={{ fontSize: 7, color: tokens.colors.ink[700] }}>
                    {row.value !== undefined && Number.isFinite(baseYear) && (
                      <Text style={{ fontWeight: 600 }}>
                        {yearForAge(row.value, person.currentAge, { baseYear })}
                        {' · '}
                      </Text>
                    )}
                    {row.note}
                  </Text>
                </TableCell>
              </TableRow>
            ))}
          </Table>
          <SpendingCoverage content={content} />
        </View>

        <View style={[styles.card, { flex: 1, marginBottom: 0 }]}>
          <Text style={styles.cardTitle}>{isGerman ? 'Marktannahmen' : 'Market Assumptions'}</Text>
          <Table>
            {marketRows.map((row, index) => (
              <TableRow key={row.label} alt={index % 2 === 1}>
                <TableCell width="58%">{row.label}</TableCell>
                <TableCell width="42%" align="right">
                  <Text style={{ fontWeight: 600, color: tokens.colors.ink[900] }}>
                    {row.value}
                  </Text>
                </TableCell>
              </TableRow>
            ))}
          </Table>
        </View>
      </View>

      {/* Phases: what actually flows in and out of the portfolio, and when */}
      {phaseRows.length > 0 && (
        <View style={[styles.card, { marginBottom: 12 }]}>
          <Text style={[styles.cardTitle, { marginBottom: 3 }]}>
            {isGerman ? 'Phasen des Plans' : 'Phases of the Plan'}
          </Text>
          <Text style={{ fontSize: 7, color: tokens.colors.ink[500], marginBottom: 4 }}>
            {isGerman
              ? `Jahresdurchschnitt je Phase, ${meanOfRuns}, ${unitCopy.tag}. Die Beträge zeigen den Depotfluss vor der Marktrendite. Entnahmen enthalten die Steuern auf Kursgewinne.`
              : `Annual averages by phase, ${meanOfRuns}, ${unitCopy.tag}. Portfolio flows are shown before market returns. Withdrawals include tax on gains.`}
          </Text>
          <Table>
            <TableRow header>
              <TableCell header width="26%">
                {isGerman ? 'Phase' : 'Phase'}
              </TableCell>
              <TableCell header width="18%">
                {isGerman ? 'Alter' : 'Ages'}
              </TableCell>
              <TableCell header width="34%">
                {isGerman ? 'Einkommensquelle' : 'Income source'}
              </TableCell>
              <TableCell header width="22%" align="right">
                {isGerman ? 'Depotfluss p.a.' : 'Portfolio flow p.a.'}
              </TableCell>
            </TableRow>
            {phaseRows.map((row, index) => (
              <TableRow key={row.phase} alt={index % 2 === 1}>
                <TableCell width="26%">
                  <Text style={{ fontWeight: 600, color: tokens.colors.ink[900] }}>
                    {row.phase}
                  </Text>
                </TableCell>
                <TableCell width="18%">{row.ages}</TableCell>
                <TableCell width="34%">
                  <Text style={{ fontSize: 7.5 }}>{row.income}</Text>
                </TableCell>
                <TableCell width="22%" align="right">
                  <Text
                    style={{
                      fontWeight: 600,
                      color: row.flow.startsWith('+')
                        ? tokens.colors.success[600]
                        : tokens.colors.ink[900],
                    }}
                  >
                    {row.flow}
                  </Text>
                </TableCell>
              </TableRow>
            ))}
          </Table>
        </View>
      )}
    </View>
  )
}
