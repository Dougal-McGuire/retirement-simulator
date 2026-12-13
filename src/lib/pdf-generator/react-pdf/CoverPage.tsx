import { View, Text, Link } from '@react-pdf/renderer'
import type { ReportContent } from '../reportTypes'
import { buildEuroUnitCopy } from '../euroUnitCopy'
import { fmtCompactCurrency, fmtCurrency, fmtNumber, fmtPercent } from '../formatters'
import { withdrawalStrategyLabel } from '../withdrawalStrategy'
import { planBandOfRate } from '../planScoreCopy'
import { reportPension } from '../pensionSwitch'
import { ReportPage } from './Document'
import { wrapName } from './fonts'
import { ProjectionChart } from './charts'
import { page, styles, tokens } from './styles'

interface CoverProps {
  content: ReportContent
  title: string
  planLabel?: string
  brand: string
  date: string
}

const { ink, accent } = tokens.colors

/** Describe the actual success criterion, including the distinction between
 * spending-only and joint success for a plan with a bequest goal. */
function outcome(content: ReportContent) {
  const {
    simulation: sim,
    profile: { person },
  } = content
  const de = content.locale === 'de'
  const locale = de ? 'de-DE' : 'en-US'
  const n = (value: number) => fmtNumber(value, { locale })
  const paths =
    sim.marketModel === 'historical'
      ? de
        ? 'historischen Startjahren'
        : 'historical start years'
      : de
        ? 'Simulationen'
        : 'simulations'
  const count = de
    ? `${n(sim.successCount)} von ${n(sim.effectiveRuns)} ${paths}`
    : `${n(sim.successCount)} of ${n(sim.effectiveRuns)} ${paths}`
  const age = person.horizonAge

  if (sim.successDefinition === 'legacyConditioned') {
    const target = fmtCurrency(sim.legacyTargetReal, locale, { cents: 'auto' })
    const funded = fmtPercent(sim.depletionSuccessRate, 1, locale)
    return {
      lead: de
        ? `In ${count} sind die Ausgaben bis Alter ${age} gedeckt und das Nachlassziel von ${target} ist erreicht.`
        : `In ${count}, spending is covered through age ${age} and the ${target} bequest goal is met.`,
      detail: de
        ? `Ohne Nachlassziel sind die Ausgaben in ${funded} der Fälle jedes Jahr gedeckt.`
        : `Without the bequest goal, spending is covered every year in ${funded} of cases.`,
    }
  }
  return {
    lead: de
      ? `In ${count} sind Ihre Ausgaben bis Alter ${age} jedes Jahr gedeckt.`
      : `In ${count}, your spending is covered every year through age ${age}.`,
    detail: de
      ? 'Die Quote gilt für die gewählten Annahmen. Wie viel Sie ausgeben können, hängt auch von der Entnahmeregel ab.'
      : 'This rate reflects your assumptions. How much you can spend also depends on the withdrawal rule.',
  }
}

export function CoverPage({ content, title, planLabel, brand, date }: CoverProps) {
  const { simulation, profile, projections, expenses, finances, ledger, assumptions } = content
  const de = content.locale === 'de'
  const locale = de ? 'de-DE' : 'en-US'
  const unit = buildEuroUnitCopy(content.units, content.locale)
  const { currentAge, retireAge, horizonAge } = profile.person
  const results = outcome(content)
  const band = planBandOfRate(simulation.successRate)
  const tone =
    band === 'strong' ? accent : band === 'watch' ? tokens.colors.warning : tokens.colors.danger
  const historical = simulation.marketModel === 'historical'
  const model = historical
    ? `${de ? 'Historischer Backtest' : 'Historical backtest'} ${simulation.historicalFirstYear}–${simulation.historicalLastYear}`
    : de
      ? 'Monte-Carlo-Simulation'
      : 'Monte Carlo simulation'
  const money = (value: number) =>
    Math.abs(value) >= 10_000_000 ? fmtCompactCurrency(value, locale) : fmtCurrency(value, locale)
  const retirement = expenses.retirement
  const retirementRange = retirement
    ? `${retirement.firstAge}–${retirement.lastAge}`
    : `${retireAge}–${horizonAge}`
  const years = retirement?.years
  const first = ledger?.firstRetirementYear
  // Only an actual pension payment is a milestone. The statutory age can
  // differ from an item's own start or be set on a plan with no pension.
  const pensionAge = reportPension(content)?.age
  const stats = [
    {
      label: de ? 'Vermögen heute' : 'Assets today',
      value: money(finances.currentAssets),
      hint: de ? `Mit ${currentAge} · Eingabe` : `Age ${currentAge} · as entered`,
    },
    {
      label: de ? 'Ruhestand' : 'Retirement',
      value: `${de ? 'Alter' : 'Age'} ${retirementRange}`,
      hint: years
        ? de
          ? `${years} ${years === 1 ? 'Jahr' : 'Jahre'} inkl. Endalter`
          : `${years} ${years === 1 ? 'year' : 'years'} incl. final age`
        : '–',
    },
    {
      label: de ? 'Jahresbudget' : 'Annual budget',
      value: money(expenses.monthlyTotal * 12 + expenses.annualTotal),
      hint: unit.inputTag,
    },
    ...(first
      ? [
          {
            label: de ? 'Entnahme im 1. Jahr' : 'Year 1 withdrawal',
            value: money(first.portfolioWithdrawal),
            hint: de
              ? `Ø mit ${first.age} · ${unit.short}`
              : `Mean at ${first.age} · ${unit.short}`,
          },
        ]
      : []),
  ]
  const longName = (planLabel?.length ?? 0) > 54
  const nameSize = longName ? 11 : 13
  return (
    <ReportPage pageStyle="cover">
      <View style={{ paddingHorizontal: page.margin.left, paddingTop: 32 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            borderBottomWidth: 1,
            borderColor: accent[600],
            paddingBottom: 10,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginRight: 6 }}>
            {[5, 8, 11].map((height) => (
              <View
                key={height}
                style={{ width: 3, height, marginRight: 1, backgroundColor: accent[600] }}
              />
            ))}
          </View>
          <Text style={{ ...styles.headerBrand, fontSize: 8, color: ink[900] }}>{brand}</Text>
          <Text style={{ flex: 1, textAlign: 'right', fontSize: 8.5, color: ink[600] }}>
            {de ? 'Vertraulich' : 'Confidential'} · {date}
          </Text>
        </View>

        <View style={{ marginTop: 20, marginBottom: 18 }}>
          <Text style={{ fontWeight: 700, fontSize: 26, letterSpacing: -0.65 }}>{title}</Text>
          {planLabel && (
            <Text
              style={{
                marginTop: 6,
                color: accent[800],
                fontSize: nameSize,
                fontWeight: 600,
                lineHeight: 1.35,
              }}
            >
              {wrapName(planLabel, page.contentWidth - 8, nameSize)}
            </Text>
          )}
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            padding: 14,
            borderLeftWidth: 3,
            borderLeftColor: tone[600],
            backgroundColor: tone[50],
          }}
        >
          <View style={{ width: 139, paddingRight: 9 }}>
            <Text style={{ ...styles.label, fontSize: 8, color: tone[700] }}>
              {de ? 'Erfolgsquote' : 'Success rate'}
            </Text>
            <Text
              style={{
                fontSize: 32,
                fontWeight: 700,
                color: tone[700],
                letterSpacing: -1,
                marginTop: 2,
              }}
            >
              {fmtPercent(simulation.successRate, 1, locale)}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: 600, fontSize: 11.5, lineHeight: 1.35 }}>
              {results.lead}
            </Text>
            <Text style={{ fontSize: 8.5, lineHeight: 1.4, marginTop: 4, color: ink[600] }}>
              {results.detail}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', marginTop: 19, marginBottom: 22 }}>
          {stats.map((stat, i) => (
            <View
              key={stat.label}
              style={{
                flex: 1,
                borderLeftWidth: i ? 0.6 : 0,
                borderLeftColor: ink[300],
                paddingLeft: i ? 10 : 0,
                paddingRight: 3,
              }}
            >
              <Text style={{ ...styles.label, color: ink[600] }}>{stat.label}</Text>
              <Text
                style={{
                  marginTop: 5,
                  marginBottom: 3,
                  fontSize: stat.value.length > 11 ? 12 : 14,
                  fontWeight: 700,
                }}
              >
                {stat.value}
              </Text>
              <Text style={{ fontSize: 7.5, color: ink[600] }}>{stat.hint}</Text>
            </View>
          ))}
        </View>

        {projections.milestones.length >= 2 && (
          <View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingTop: 13,
                borderTopWidth: 0.8,
                borderTopColor: ink[300],
              }}
            >
              <Text style={{ fontWeight: 700, fontSize: 14 }}>
                {de ? `Vermögen bis Alter ${horizonAge}` : `Assets through age ${horizonAge}`}
              </Text>
              <Text
                style={{
                  flex: 1,
                  textAlign: 'right',
                  fontSize: 9,
                  fontWeight: 600,
                  color: ink[600],
                }}
              >
                {unit.chart}
              </Text>
            </View>
            <Text style={{ fontSize: 8.5, color: ink[600], marginTop: 5, marginBottom: 9 }}>
              {de
                ? 'Die Linie zeigt den Median zum Jahresende. Zwischen P10 und P90 liegen die mittleren 80 % der Verläufe.'
                : 'The line shows the year-end median. The band from P10 to P90 contains the middle 80% of outcomes.'}
            </Text>
            <ProjectionChart
              cover
              data={projections.milestones}
              width={page.contentWidth}
              height={longName ? 186 : 205}
              locale={content.locale}
              retireAge={retireAge}
              pensionAge={pensionAge}
            />
          </View>
        )}
        <Text style={{ fontSize: 8.5, lineHeight: 1.45, color: ink[600], marginTop: 7 }}>
          {unit.statement}
        </Text>

        <View
          style={{
            flexDirection: 'row',
            marginTop: 17,
            paddingTop: 13,
            borderTopWidth: 0.8,
            borderTopColor: ink[300],
          }}
        >
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.label}>{de ? 'Entnahmeregel' : 'Withdrawal rule'}</Text>
            <Text style={{ fontWeight: 600, fontSize: 10, marginTop: 4 }}>
              {withdrawalStrategyLabel(assumptions.withdrawalStrategy, de)}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{de ? 'Rechenmodell' : 'Model'}</Text>
            <Text style={{ fontWeight: 600, fontSize: 10, marginTop: 4 }}>
              {model.toUpperCase()}
            </Text>
          </View>
        </View>
        <View
          style={{
            flexDirection: 'row',
            marginTop: 20,
            borderTopWidth: 1,
            borderTopColor: accent[600],
            paddingTop: 10,
          }}
        >
          {[
            ['summary', de ? '01   Ergebnis im Überblick' : '01   Results at a glance'],
            ['results', de ? '03   Vermögensverlauf' : '03   Asset projections'],
            ['spending', de ? '04   Ausgaben im Detail' : '04   Spending details'],
          ].map(([id, label]) => (
            <Link
              key={id}
              src={`#section-${id}`}
              style={{
                flex: 1,
                color: accent[700],
                textDecoration: 'none',
                fontSize: 9,
                fontWeight: 600,
              }}
            >
              {label}
            </Link>
          ))}
        </View>
      </View>
      <View
        style={{
          position: 'absolute',
          left: page.margin.left,
          right: page.margin.right,
          bottom: 30,
          paddingTop: 9,
          borderTopWidth: 0.6,
          borderTopColor: ink[300],
        }}
      >
        <Text style={{ fontSize: 8, lineHeight: 1.45, color: ink[600] }}>
          {de
            ? 'Diese Modellrechnung beruht auf Ihren Eingaben und ist keine Garantie für künftige Ergebnisse. Sie ersetzt keine Anlage-, Steuer- oder Rechtsberatung.'
            : 'This projection is based on your inputs. It cannot guarantee future results and does not replace investment, tax or legal advice.'}
        </Text>
      </View>
    </ReportPage>
  )
}
