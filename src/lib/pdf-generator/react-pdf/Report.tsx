import React from 'react'
import { View, Text, Link } from '@react-pdf/renderer'
import { ReportDocument, ReportPage } from './Document'
import { CoverPage } from './CoverPage'
import { fitLabel } from './fonts'
import { ExecutiveSummary, Inputs, Results, Spending, Recommendations } from './sections'
import { SectionHeader, Table, TableRow, TableCell } from './primitives'
import { styles, tokens } from './styles'
import type { ReportContent } from '@/lib/pdf-generator/reportTypes'
import {
  fmtCurrency,
  fmtDateLong,
  fmtNumber,
  fmtInputRate,
  fmtPercent,
} from '@/lib/pdf-generator/formatters'
import { buildMethodologyCopy } from '@/lib/pdf-generator/methodologyCopy'
import { buildEuroUnitCopy } from '@/lib/pdf-generator/euroUnitCopy'
import { reportPension } from '@/lib/pdf-generator/pensionSwitch'

interface RetirementReportProps {
  content: ReportContent
}

/** Longest plan name that fits the running header next to brand and date. */
const RUNNING_HEADER_PLAN_CHARS = 60
/** Longest plan name that fits the footer's left third next to the report id. */
const RUNNING_FOOTER_PLAN_CHARS = 26

interface ReportSection {
  id: string
  number: string
  title: string
  description: string
  render: () => React.ReactNode
}

function AppendixSection({
  content,
  isGerman,
  intlLocale,
  sectionNumber,
}: {
  content: ReportContent
  isGerman: boolean
  intlLocale: string
  sectionNumber: string
}) {
  const { assumptions, profile, expenses, finances, simulation } = content
  const annualSpend = expenses.monthlyTotal * 12 + expenses.annualTotal
  const isHistorical = simulation.marketModel === 'historical'
  const runsLabel = fmtNumber(simulation.effectiveRuns, { locale: intlLocale })
  const legacyConditioned = simulation.successDefinition === 'legacyConditioned'
  // Every "how the number was produced" sentence comes from one place.
  const copy = buildMethodologyCopy(content)

  const { methodology: methodologyText, successRate: successGlossaryText } = copy

  // Percentiles have the card to the left of the glossary to themselves; an
  // entry here would say the same thing twice on one page.
  const glossary: Array<{ term: string; text: string }> = isGerman
    ? [
        {
          term: 'Erfolgsquote',
          text: successGlossaryText,
        },
        {
          term: 'Planungs-Score',
          text: copy.planScore,
        },
        {
          term: 'Überbrückungsphase',
          text: copy.bridge,
        },
        {
          term: 'Entnahmerate',
          text: copy.withdrawalRate,
        },
        {
          term: 'Realrendite',
          text: 'Rendite nach Kosten und Inflation: (1 + Rendite) × (1 − Kosten) / (1 + Inflation) − 1.',
        },
      ]
    : [
        {
          term: 'Success rate',
          text: successGlossaryText,
        },
        {
          term: 'Plan score',
          text: copy.planScore,
        },
        {
          term: 'Bridge phase',
          text: copy.bridge,
        },
        {
          term: 'Withdrawal rate',
          text: copy.withdrawalRate,
        },
        {
          term: 'Real return',
          text: 'Return after costs and inflation: (1 + return) × (1 − costs) / (1 + inflation) − 1.',
        },
      ]

  const limitations = copy.limitations

  const parameterRecap: Array<{ label: string; value: string }> = [
    {
      label: isGerman
        ? 'Alter heute / Ruhestand / Rente / Ende'
        : 'Age today / retirement / pension / end',
      value: `${profile.person.currentAge} · ${profile.person.retireAge} · ${reportPension(content)?.age ?? '–'} · ${profile.person.horizonAge}`,
    },
    {
      label: isGerman ? 'Startvermögen' : 'Starting assets',
      value: fmtCurrency(finances.currentAssets, intlLocale),
    },
    {
      label: isGerman ? 'Sparleistung p.a.' : 'Annual savings',
      value: fmtCurrency(finances.annualSavings, intlLocale),
    },
    {
      label: isGerman ? 'Jahresbudget' : 'Annual budget',
      value: fmtCurrency(annualSpend, intlLocale),
    },
    {
      label: isGerman ? 'Rendite / Volatilität' : 'Return / volatility',
      value: `${fmtInputRate(assumptions.expectedReturn, 1, intlLocale)} / ${fmtInputRate(assumptions.returnVolatility, 1, intlLocale)}`,
    },
    {
      label: isGerman ? 'Inflation / Volatilität' : 'Inflation / volatility',
      value: `${fmtInputRate(assumptions.inflation, 1, intlLocale)} / ${fmtInputRate(assumptions.inflationVolatility, 1, intlLocale)}`,
    },
    {
      label: isGerman ? 'Marktmodell' : 'Market model',
      value: isHistorical
        ? isGerman
          ? `Historisch ${simulation.historicalFirstYear}–${simulation.historicalLastYear}`
          : `Historical ${simulation.historicalFirstYear}–${simulation.historicalLastYear}`
        : isGerman
          ? 'Monte Carlo (lognormal)'
          : 'Monte Carlo (lognormal)',
    },
    {
      label: isHistorical
        ? isGerman
          ? 'Historische Pfade'
          : 'Historical paths'
        : isGerman
          ? 'Simulationsläufe'
          : 'Simulation runs',
      value: runsLabel,
    },
    {
      label: isGerman ? 'Erfolgsdefinition' : 'Success defined as',
      value: legacyConditioned
        ? isGerman
          ? 'Ausgaben gedeckt + Nachlassziel'
          : 'spending funded + bequest goal'
        : isGerman
          ? 'Ausgaben jedes Jahr gedeckt'
          : "every year's spending funded",
    },
  ]

  const percentileRows = [
    {
      key: 'P10',
      text: isGerman
        ? 'Konservatives Stressszenario — 10 % der Simulationsläufe verlaufen schlechter.'
        : 'Conservative stress scenario — 10% of simulation runs perform worse.',
    },
    {
      key: 'P20',
      text: isGerman
        ? 'Vorsichtiges Szenario — 20 % der Läufe verlaufen schlechter.'
        : 'Cautious scenario — 20% of runs perform worse.',
    },
    {
      key: 'P50',
      text: isGerman
        ? 'Medianpfad — der typische Verlauf über alle Läufe.'
        : 'Median path — the typical trajectory across all runs.',
    },
    {
      key: 'P80',
      text: isGerman
        ? 'Günstiges Szenario — 20 % der Läufe verlaufen besser.'
        : 'Favourable scenario — 20% of runs perform better.',
    },
    {
      key: 'P90',
      text: isGerman
        ? 'Positives Szenario — 10 % der Läufe verlaufen besser.'
        : 'Upside scenario — 10% of runs perform better.',
    },
  ]

  return (
    <View id="section-appendix">
      <SectionHeader
        number={sectionNumber}
        overline={isGerman ? 'Anhang' : 'Appendix'}
        title={isGerman ? 'Methodik & Hinweise' : 'Methodology & Notes'}
        lead={
          isGerman
            ? 'Grundlagen der Simulation, Lesehilfe für Perzentile und rechtliche Hinweise.'
            : 'Simulation fundamentals, a guide to reading percentiles, and legal notes.'
        }
      />

      {/* The legal note sits under the methodology, in the space the taller
          parameter table leaves free — the limits below can then use the full
          width, which is what keeps the appendix on one page. */}
      <View style={{ flexDirection: 'row', marginBottom: 6 }}>
        <View style={{ width: '55%', marginRight: 10 }}>
          <View style={[styles.card, { marginBottom: 6 }]}>
            <Text style={styles.cardTitle}>{isGerman ? 'Methodik' : 'Methodology'}</Text>
            <Text style={{ fontSize: 7, color: tokens.colors.ink[700], lineHeight: 1.3 }}>
              {methodologyText}
            </Text>
          </View>
          <View style={[styles.cardMuted, { marginBottom: 0, paddingVertical: 6 }]}>
            <Text
              style={{
                fontSize: 8,
                fontWeight: 600,
                color: tokens.colors.ink[900],
                marginBottom: 2,
              }}
            >
              {isGerman ? 'Wichtiger Hinweis' : 'Important Note'}
            </Text>
            <Text style={{ fontSize: 6.6, color: tokens.colors.ink[600], lineHeight: 1.35 }}>
              {isGerman
                ? 'Dieser Bericht dient ausschließlich der Information und stellt keine Anlage-, Steuer- oder Rechtsberatung dar. Alle Projektionen sind modellbasierte Schätzungen; tatsächliche Ergebnisse können erheblich abweichen. Vergangene Wertentwicklungen sind kein verlässlicher Indikator für zukünftige Ergebnisse.'
                : 'This report is provided for information purposes only and does not constitute investment, tax, or legal advice. All projections are model-based estimates; actual outcomes may differ materially. Past performance is not a reliable indicator of future results.'}
            </Text>
          </View>
        </View>

        <View style={[styles.card, { flex: 1, marginBottom: 0 }]}>
          <Text style={styles.cardTitle}>
            {isGerman ? 'Verwendete Parameter' : 'Parameters Used'}
          </Text>
          <Table>
            {parameterRecap.map((row, index) => (
              <TableRow key={row.label} alt={index % 2 === 1}>
                <TableCell width="54%">
                  <Text style={{ fontSize: 7.5, lineHeight: 1.4 }}>{row.label}</Text>
                </TableCell>
                <TableCell width="46%" align="right">
                  <Text style={{ fontSize: 7.5, fontWeight: 600, color: tokens.colors.ink[900] }}>
                    {row.value}
                  </Text>
                </TableCell>
              </TableRow>
            ))}
          </Table>
        </View>
      </View>

      <View style={{ flexDirection: 'row', marginBottom: 6 }}>
        <View style={[styles.card, { width: '34%', marginRight: 10, marginBottom: 0 }]}>
          <Text style={styles.cardTitle}>
            {isGerman ? 'Perzentile richtig lesen' : 'How to Read Percentiles'}
          </Text>
          <Table>
            {percentileRows.map((row, index) => (
              <TableRow key={row.key} alt={index % 2 === 1}>
                <TableCell width="20%">
                  <Text style={{ fontWeight: 600, color: tokens.colors.accent[700] }}>
                    {row.key}
                  </Text>
                </TableCell>
                <TableCell width="80%">
                  <Text style={{ fontSize: 6.8, lineHeight: 1.3 }}>{row.text}</Text>
                </TableCell>
              </TableRow>
            ))}
          </Table>
        </View>

        <View style={[styles.card, { flex: 1, marginBottom: 0 }]}>
          <Text style={styles.cardTitle}>{isGerman ? 'Glossar' : 'Glossary'}</Text>
          {glossary.map((entry) => (
            <View key={entry.term} style={{ marginBottom: 3 }}>
              <Text style={{ fontSize: 7.2, fontWeight: 600, color: tokens.colors.ink[900] }}>
                {entry.term}
              </Text>
              <Text
                style={{
                  fontSize: 6.6,
                  color: tokens.colors.ink[600],
                  lineHeight: 1.3,
                  marginTop: 1,
                }}
              >
                {entry.text}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.card, { marginBottom: 0, paddingVertical: 8 }]}>
        <Text style={[styles.cardTitle, { marginBottom: 4 }]}>
          {isGerman ? 'Grenzen des Modells' : 'Limits of the Model'}
        </Text>
        {limitations.map((limitation) => (
          <View key={limitation} style={{ flexDirection: 'row', marginBottom: 1.8 }}>
            <View
              style={{
                width: 4,
                height: 4,
                backgroundColor: tokens.colors.accent[600],
                marginTop: 3.5,
                marginRight: 6,
              }}
            />
            <Text
              style={{ flex: 1, fontSize: 6.6, color: tokens.colors.ink[600], lineHeight: 1.3 }}
            >
              {limitation}
            </Text>
          </View>
        ))}
      </View>
    </View>
  )
}

export function RetirementReport({ content }: RetirementReportProps) {
  const { metadata, profile, expenses, simulation } = content
  const isHistoricalModel = simulation.marketModel === 'historical'
  const intlLocale = content.locale === 'en' ? 'en-US' : 'de-DE'
  const isGerman = content.locale !== 'en'

  const brandName = isGerman ? 'Ruhestandsplaner' : 'Retirement Simulator'
  const reportTitle = isGerman ? 'Ruhestandsbericht' : 'Retirement Plan Report'
  const generatedLong = fmtDateLong(metadata.generatedAt, intlLocale)

  // The plan the figures come from. Named on the cover, in the running header
  // and in the footer, so an exported PDF is identifiable on its own. Unsaved
  // draft edits are tagged explicitly so a report exported mid-edit is never
  // mistaken for the saved plan whose name it carries.
  const planName = metadata.planName?.trim()
  const isDraft = metadata.isDraft === true
  const planLabel = 'Plan'
  const draftLong = isGerman ? 'Entwurf · ungespeicherte Änderungen' : 'Draft · unsaved changes'
  const draftShort = isGerman ? 'Entwurf' : 'Draft'
  const coverPlanLine = planName
    ? isDraft
      ? `${planLabel}: ${planName} (${draftLong})`
      : `${planLabel}: ${planName}`
    : isDraft
      ? draftLong
      : undefined
  const documentTitle = planName
    ? `${reportTitle} — ${planName}${isDraft ? ` (${draftShort})` : ''}`
    : isDraft
      ? `${reportTitle} (${draftShort})`
      : reportTitle
  // The running header and footer are single lines: a long name is cut there
  // (with an ellipsis) rather than wrapped into the page. The cover prints it
  // in full.
  const shortPlan = (limit: number) => {
    if (!planName) return undefined
    const budget = isDraft ? Math.max(10, limit - draftShort.length - 3) : limit
    const space = limit === RUNNING_HEADER_PLAN_CHARS ? 255 : 105
    const base = fitLabel(planName, space - (isDraft ? 34 : 0), budget)
    return isDraft ? `${base} (${draftShort})` : base
  }

  const headerConfig = {
    brand: brandName,
    right: planName
      ? `${planLabel}: ${shortPlan(RUNNING_HEADER_PLAN_CHARS)}  ·  ${generatedLong}`
      : isDraft
        ? `${reportTitle} (${draftShort})  ·  ${generatedLong}`
        : `${reportTitle}  ·  ${generatedLong}`,
  }
  const footerConfig = {
    left: planName
      ? `${planLabel}: ${shortPlan(RUNNING_FOOTER_PLAN_CHARS)}  ·  ${metadata.id}`
      : isDraft
        ? `${draftShort}  ·  ${metadata.id}`
        : metadata.id,
    center: isGerman
      ? 'Vertraulich · Keine Anlageberatung'
      : 'Confidential · Not investment advice',
    showPageNumber: true,
    pageLabel: isGerman ? 'Seite' : 'Page',
    pageOfLabel: isGerman ? 'von' : 'of',
  }

  const annualSpend = expenses.monthlyTotal * 12 + expenses.annualTotal
  const successRate = profile.success.successRate
  // Nominal or today's purchasing power — the app's € switch at export time.
  const unitCopy = buildEuroUnitCopy(content.units, content.locale)

  const sections: ReportSection[] = [
    {
      id: 'section-summary',
      number: '01',
      title: isGerman ? 'Ergebnis im Überblick' : 'Results at a glance',
      description: isGerman
        ? 'Erfolgsquote, Planungs-Score und Kernbefunde im Überblick'
        : 'Success rate, plan score, and key findings at a glance',
      render: () => <ExecutiveSummary content={content} sectionNumber="01" />,
    },
    {
      id: 'section-inputs',
      number: '02',
      title: isGerman ? 'Planungsannahmen' : 'Planning Assumptions',
      description: isGerman
        ? 'Zeithorizont, Vermögensdaten und Marktannahmen'
        : 'Timeline, financial position, and market assumptions',
      render: () => <Inputs content={content} sectionNumber="02" />,
    },
    {
      id: 'section-results',
      number: '03',
      title: isGerman ? 'Simulationsergebnis' : 'Simulation Outcome',
      description: isGerman
        ? 'Vermögensentwicklung nach Perzentilen über den Planungshorizont'
        : 'Asset projection by percentile across the planning horizon',
      render: () => <Results content={content} sectionNumber="03" />,
    },
    {
      id: 'section-spending',
      number: '04',
      title: isGerman ? 'Ausgabenanalyse' : 'Spending Analysis',
      description: isGerman
        ? 'Budgetstruktur und größte Kostentreiber'
        : 'Budget structure and largest cost drivers',
      render: () => <Spending content={content} sectionNumber="04" />,
    },
    {
      id: 'section-recommendations',
      number: '05',
      title: isGerman ? 'Handlungsempfehlungen' : 'Recommended Actions',
      description: isGerman
        ? 'Priorisierte Maßnahmen zur Stärkung des Plans'
        : 'Prioritised measures to strengthen the plan',
      render: () => <Recommendations content={content} sectionNumber="05" />,
    },
    {
      id: 'section-appendix',
      number: '06',
      title: isGerman ? 'Methodik & Hinweise' : 'Methodology & Notes',
      description: isGerman
        ? 'Simulationsgrundlagen, Lesehilfe und rechtliche Hinweise'
        : 'Simulation fundamentals, reading guide, and legal notes',
      render: () => (
        <AppendixSection
          content={content}
          isGerman={isGerman}
          intlLocale={intlLocale}
          sectionNumber="06"
        />
      ),
    },
  ]

  const readingGuide = [
    {
      step: isGerman ? 'Schritt 1' : 'Step 1',
      title: isGerman ? 'Erfolgsquote prüfen' : 'Read the success rate',
      text:
        simulation.successDefinition === 'legacyConditioned'
          ? isGerman
            ? `Hier zählen nur Verläufe, die alle Ausgaben und das Nachlassziel decken. Ohne Nachlassziel liegt die Quote bei ${fmtPercent(simulation.depletionSuccessRate, 1, intlLocale)}.`
            : `The rate counts paths that cover spending and meet your bequest goal. For spending alone it is ${fmtPercent(simulation.depletionSuccessRate, 1, intlLocale)}.`
          : isGerman
            ? 'Die Quote zeigt, in wie vielen Verläufen die Ausgaben jedes Jahr gedeckt sind. Die Annahmen dazu finden Sie in Abschnitt 02.'
            : 'The rate counts paths in which spending is covered every year. See section 02 for the assumptions behind it.',
    },
    {
      step: isGerman ? 'Schritt 2' : 'Step 2',
      title: isGerman ? 'Bandbreite lesen' : 'Read the range',
      text: isGerman
        ? 'Vergleichen Sie in Abschnitt 03 den Median mit P10. In etwa einem von zehn Verläufen liegt das Vermögen im jeweiligen Jahr unter P10.'
        : 'Compare the median with P10 in section 03. In a given year, roughly one in ten paths has assets below P10.',
    },
    {
      step: isGerman ? 'Schritt 3' : 'Step 3',
      title: isGerman ? 'Ausgaben abgleichen' : 'Review your spending',
      text: isGerman
        ? 'Prüfen Sie Ihr Jahresbudget und einzelne Zahlungen in Abschnitt 04. Abschnitt 05 zeigt, wie sich Änderungen auswirken können.'
        : 'Review your annual budget and individual payments in section 04. Section 05 explores how changes could affect your plan.',
    },
  ]

  const figureLegend: Array<{
    label: string
    text: string
    color: string
    kind: 'line' | 'swatch'
  }> = [
    {
      label: isGerman ? 'Mittellinie' : 'Centre line',
      text: isGerman ? 'Medianpfad (P50)' : 'median path (P50)',
      color: tokens.colors.accent[600],
      kind: 'line',
    },
    {
      label: isGerman ? 'Farbfläche' : 'Shaded band',
      text: isGerman ? 'P10–P90, mittlere 80 % der Verläufe' : 'P10–P90, middle 80% of paths',
      color: tokens.colors.accent[100],
      kind: 'swatch',
    },
    {
      label: isGerman ? 'Senkrechte Striche' : 'Vertical dashes',
      text: isGerman ? 'Ruhestand oder Rentenbeginn' : 'retirement or pension start',
      color: tokens.colors.brand.marker,
      kind: 'line',
    },
    {
      label: isGerman ? 'Rote Markierung' : 'Red marker',
      text: isGerman ? 'Deckungslücke im Stressszenario' : 'shortfall in the stress scenario',
      color: tokens.colors.danger[600],
      kind: 'line',
    },
  ]

  // The list of scheduled payments may continue onto more pages. Resolve
  // the two final sections from the actual page count on the layout pass.
  const toc = sections.map((section, index) => ({
    ...section,
    page: (totalPages: number) =>
      index < 4 ? index + 3 : totalPages - (sections.length - 1 - index),
  }))

  return (
    <ReportDocument
      title={documentTitle}
      subject={
        isGerman
          ? isHistoricalModel
            ? 'Historischer Backtest Ruhestandsplanung'
            : 'Monte-Carlo Analyse Ruhestandsplanung'
          : isHistoricalModel
            ? 'Historical backtest retirement planning analysis'
            : 'Monte Carlo retirement planning analysis'
      }
    >
      <CoverPage
        content={content}
        brand={brandName}
        title={reportTitle}
        date={generatedLong}
        planLabel={coverPlanLine}
      />

      {/* Table of contents */}
      <ReportPage header={headerConfig} footer={footerConfig}>
        <View>
          <SectionHeader
            overline={isGerman ? 'Übersicht' : 'Overview'}
            title={isGerman ? 'Inhaltsverzeichnis' : 'Table of Contents'}
          />

          {toc.map((entry) => (
            <Link key={entry.id} src={`#${entry.id}`} style={{ textDecoration: 'none' }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 9,
                  borderBottomWidth: 0.5,
                  borderBottomColor: tokens.colors.ink[200],
                }}
              >
                <Text
                  style={{
                    width: 30,
                    fontSize: 11,
                    fontWeight: 700,
                    color: tokens.colors.accent[600],
                  }}
                >
                  {entry.number}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: 600, color: tokens.colors.ink[900] }}>
                    {entry.title}
                  </Text>
                  <Text style={{ fontSize: 7.5, color: tokens.colors.ink[500], marginTop: 2 }}>
                    {entry.description}
                  </Text>
                </View>
                <Text
                  style={{
                    width: 20,
                    textAlign: 'right',
                    fontSize: 10,
                    fontWeight: 600,
                    color: tokens.colors.ink[800],
                  }}
                  render={({ totalPages }) => String(entry.page(totalPages))}
                />
              </View>
            </Link>
          ))}

          {/* At a glance strip */}
          <View style={{ marginTop: 20 }}>
            <Text style={[styles.label, { marginBottom: 8 }]}>
              {isGerman ? 'Kurzüberblick' : 'At a Glance'}
            </Text>
            <View style={{ flexDirection: 'row' }}>
              <View
                style={[styles.cardMuted, { flex: 1, marginRight: 10, marginBottom: 0 }]}
                wrap={false}
              >
                <Text style={styles.kpiLabel}>{isGerman ? 'Erfolgsquote' : 'Success Rate'}</Text>
                <Text style={styles.kpiValue}>{fmtPercent(successRate, 1, intlLocale)}</Text>
                <Text style={styles.kpiDescription}>
                  {simulation.successDefinition === 'legacyConditioned'
                    ? isGerman
                      ? 'Ausgaben gedeckt + Nachlassziel erreicht'
                      : 'spending funded + bequest goal met'
                    : isGerman
                      ? 'Anteil der Läufe ohne Deckungslücke'
                      : 'share of runs with no shortfall'}
                  {profile.success.label
                    ? isGerman
                      ? ` · Einstufung: ${profile.success.label}`
                      : ` · graded: ${profile.success.label}`
                    : ''}
                </Text>
              </View>
              <View
                style={[styles.cardMuted, { flex: 1, marginRight: 10, marginBottom: 0 }]}
                wrap={false}
              >
                <Text style={styles.kpiLabel}>{isGerman ? 'Planungs-Score' : 'Plan Score'}</Text>
                <Text style={styles.kpiValue}>
                  {profile.success.score !== null
                    ? `${fmtNumber(profile.success.score, { locale: intlLocale })} / 100`
                    : '–'}
                </Text>
                {/* No band next to the score: the band grades the success
                    rate, and is printed there. */}
                <Text style={styles.kpiDescription}>
                  {profile.success.score === null
                    ? isGerman
                      ? 'Nicht verfügbar'
                      : 'Not available'
                    : profile.success.components.length > 1
                      ? isGerman
                        ? 'aus Erfolgsquote und Entnahmerate'
                        : 'from success rate and withdrawal rate'
                      : isGerman
                        ? 'entspricht der Erfolgsquote'
                        : 'equals the success rate'}
                </Text>
              </View>
              <View
                style={[styles.cardMuted, { flex: 1, marginRight: 10, marginBottom: 0 }]}
                wrap={false}
              >
                <Text style={styles.kpiLabel}>{isGerman ? 'Jahresbudget' : 'Annual Budget'}</Text>
                <Text style={styles.kpiValue}>{fmtCurrency(annualSpend, intlLocale)}</Text>
                <Text style={styles.kpiDescription}>
                  {isGerman
                    ? `Ausgaben pro Jahr, ${unitCopy.inputTag}`
                    : `Spending per year, ${unitCopy.inputTag}`}
                </Text>
              </View>
              <View style={[styles.cardMuted, { flex: 1, marginBottom: 0 }]} wrap={false}>
                <Text style={styles.kpiLabel}>
                  {isHistoricalModel
                    ? isGerman
                      ? 'Historische Pfade'
                      : 'Historical Paths'
                    : isGerman
                      ? 'Simulationen'
                      : 'Simulations'}
                </Text>
                <Text style={styles.kpiValue}>
                  {fmtNumber(simulation.effectiveRuns, { locale: intlLocale })}
                </Text>
                <Text style={styles.kpiDescription}>
                  {isHistoricalModel
                    ? `${simulation.historicalFirstYear}–${simulation.historicalLastYear}`
                    : isGerman
                      ? 'Monte-Carlo-Läufe'
                      : 'Monte Carlo runs'}
                </Text>
              </View>
            </View>
          </View>

          {/* Reading guide — turns the second page into orientation rather
              than a mostly empty list of links. */}
          <View style={{ marginTop: 20 }}>
            <Text style={[styles.label, { marginBottom: 8 }]}>
              {isGerman ? 'So lesen Sie diesen Bericht' : 'How to Read This Report'}
            </Text>
            <View style={{ flexDirection: 'row' }}>
              {readingGuide.map((entry, index) => (
                <View
                  key={entry.title}
                  style={[
                    styles.cardAccent,
                    {
                      flex: 1,
                      marginRight: index < readingGuide.length - 1 ? 10 : 0,
                      marginBottom: 0,
                    },
                  ]}
                  wrap={false}
                >
                  <Text
                    style={{
                      fontSize: 6.5,
                      fontWeight: 600,
                      letterSpacing: 0.8,
                      textTransform: 'uppercase',
                      color: tokens.colors.ink[500],
                    }}
                  >
                    {entry.step}
                  </Text>
                  <Text
                    style={{
                      fontSize: 9.5,
                      fontWeight: 600,
                      color: tokens.colors.ink[900],
                      marginTop: 4,
                      marginBottom: 3,
                    }}
                  >
                    {entry.title}
                  </Text>
                  <Text style={{ fontSize: 7.5, color: tokens.colors.ink[600], lineHeight: 1.5 }}>
                    {entry.text}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Figure conventions — one legend for every chart in the report */}
          <View style={[styles.cardMuted, { marginTop: 16, marginBottom: 0 }]}>
            <Text style={[styles.cardTitle, { marginBottom: 6 }]}>
              {isGerman ? 'Farben und Linien in den Grafiken' : 'Colours and Lines in the Figures'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {figureLegend.map((item, index) => (
                <View
                  key={item.label}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    width: '50%',
                    paddingRight: index % 2 === 0 ? 10 : 0,
                    marginBottom: 5,
                  }}
                >
                  <View
                    style={{
                      width: 12,
                      height: item.kind === 'swatch' ? 7 : 2,
                      marginTop: item.kind === 'swatch' ? 1.5 : 4,
                      marginRight: 6,
                      backgroundColor: item.color,
                    }}
                  />
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 7.5,
                      color: tokens.colors.ink[600],
                      lineHeight: 1.4,
                    }}
                  >
                    <Text style={{ fontWeight: 600, color: tokens.colors.ink[900] }}>
                      {item.label}
                    </Text>
                    {' — '}
                    {item.text}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ReportPage>

      {sections.map((section) => (
        <ReportPage key={section.id} header={headerConfig} footer={footerConfig}>
          {/* A wrapping View repeats its ID on each continuation page.
              A separate anchor sends both links to the first page. */}
          <View id={section.id} wrap={false} />
          {section.render()}
        </ReportPage>
      ))}
    </ReportDocument>
  )
}

export default RetirementReport
