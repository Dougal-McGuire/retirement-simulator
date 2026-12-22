import type { ReportContent } from '@/lib/pdf-generator/reportTypes'
import { allPensionsSwitchedOff } from '@/lib/pdf-generator/pensionSwitch'
import {
  fmtCurrency,
  fmtNumber,
  fmtInputRate,
  fmtPercent,
  fmtRatioPercent,
} from '@/lib/pdf-generator/formatters'
import {
  withdrawalStrategyLabel,
  withdrawalStrategySummary,
} from '@/lib/pdf-generator/withdrawalStrategy'
import { buildEuroUnitCopy } from '@/lib/pdf-generator/euroUnitCopy'
import { pensionInsuranceRate } from '@/lib/simulation/cashFlows'
import { LIFE_TABLE_PERIOD, longevityBeyond } from '@/lib/longevity/lifeTable'
import { planScoreGlossary } from '@/lib/pdf-generator/planScoreCopy'

/**
 * A year counts as funded while its shortfall stays within this share of the
 * spending the plan asked for — the engine's `UNFUNDED_SPENDING_TOLERANCE`
 * (`src/lib/simulation/engine.ts`), which the success rate and the depletion
 * data are counted with. Mirrored rather than imported: the report's glossary
 * quotes it, and importing it would pull the whole engine into the report
 * worker's bundle. `methodologyCopy.test.ts` fails if the two ever differ.
 */
export const UNFUNDED_SPENDING_TOLERANCE = 0.01

/**
 * Every sentence in the report that describes *how the number was produced*.
 *
 * Pulled out of the appendix component so it can be asserted on directly: this
 * is the copy that used to call a 125-path historical backtest "a Monte Carlo
 * simulation with 500 independent runs" and claim allowances were not modelled
 * while the assumptions table listed them.
 */
export interface MethodologyCopy {
  /**
   * The "Methodology" paragraph, describing the model that actually ran and
   * which euro its figures are printed in.
   */
  methodology: string
  /** The euro-unit part of `methodology` on its own (nominal vs. deflated). */
  units: string
  /** Glossary entry for the success rate, matching the success definition. */
  successRate: string
  /** Glossary entry for the plan score, with the weights actually applied. */
  planScore: string
  /**
   * Glossary entry for the withdrawal rate — the wording of
   * `firstYearWithdrawalRate`, the one definition every surface uses.
   */
  withdrawalRate: string
  /** Glossary entry for the bridge phase — the wording of `computeBridgeAnalysis`. */
  bridge: string
  /** "Limits of the model" bullets, in print order. */
  limitations: string[]
}

export function buildMethodologyCopy(content: ReportContent): MethodologyCopy {
  const { assumptions, profile, simulation } = content
  const isGerman = content.locale !== 'en'
  const intlLocale = content.locale === 'en' ? 'en-US' : 'de-DE'
  const isHistorical = simulation.marketModel === 'historical'
  const legacyConditioned = simulation.successDefinition === 'legacyConditioned'
  const runsLabel = fmtNumber(simulation.effectiveRuns, { locale: intlLocale })
  const pct = (share: number) => fmtPercent(share, 1, intlLocale)
  const money = (value: number) => fmtCurrency(value, intlLocale)
  const capGains = fmtInputRate(assumptions.capitalGainsTax / 100, 1, intlLocale)

  /**
   * The success-rate entry has to state which question the headline number
   * answers. With a bequest goal active it answers a strictly harder one, so
   * both numbers are printed with their own labels rather than one ambiguous
   * "share of successful runs".
   *
   * A run succeeds when every year's spending was paid — by income and
   * portfolio together. That is the engine's definition; a portfolio at zero
   * is not a failure while pensions and income pay the budget, so the entry
   * does not speak of capital "surviving".
   */
  const tolerance = fmtPercent(UNFUNDED_SPENDING_TOLERANCE, 0, intlLocale)
  const funded = isGerman
    ? `die Ausgaben bis Alter ${profile.person.horizonAge} in jedem Jahr gedeckt sind — aus Einnahmen und Depot zusammen; eine Lücke bis ${tolerance} der Jahresausgaben gilt noch als gedeckt`
    : `every year's spending to age ${profile.person.horizonAge} is funded — by income and portfolio together; a gap of up to ${tolerance} of a year's spending still counts as funded`
  const successRate = isGerman
    ? legacyConditioned
      ? `Anteil der Läufe, in denen ${funded} UND am Ende mindestens ${fmtCurrency(simulation.legacyTargetReal, intlLocale, { cents: 'auto' })} in heutiger Kaufkraft übrig bleiben: ${pct(simulation.successRate)}. Ohne Nachlassziel: ${pct(simulation.depletionSuccessRate)}.`
      : `Anteil der Läufe, in denen ${funded}: ${pct(simulation.successRate)}. Dieser Plan hat kein Nachlassziel.`
    : legacyConditioned
      ? `Share of runs in which ${funded} AND at least ${fmtCurrency(simulation.legacyTargetReal, intlLocale, { cents: 'auto' })} in today's euros is left at the end: ${pct(simulation.successRate)}. Without the bequest goal the figure is ${pct(simulation.depletionSuccessRate)}.`
      : `Share of runs in which ${funded}: ${pct(simulation.successRate)}. This plan sets no bequest goal.`

  const strategyClause = isGerman
    ? `In der Entnahmephase kommt die Strategie „${withdrawalStrategyLabel(assumptions.withdrawalStrategy, true)}“ zur Anwendung — ${withdrawalStrategySummary(assumptions.withdrawalStrategy, true)}`
    : `The drawdown phase applies the "${withdrawalStrategyLabel(assumptions.withdrawalStrategy, false)}" strategy — ${withdrawalStrategySummary(assumptions.withdrawalStrategy, false)}`

  /**
   * Under the historical model there is no lognormal draw and no Monte Carlo:
   * the engine replays a real series once per available start year, and the
   * ROI / volatility / inflation assumptions printed elsewhere are unused.
   */
  const modelText = isHistorical
    ? isGerman
      ? `Die Analyse ist ein historischer Backtest: keine Zufallsziehung, sondern ${runsLabel} Durchläufe der tatsächlichen Marktgeschichte ${simulation.historicalFirstYear}–${simulation.historicalLastYear} — einer je möglichem Startjahr. Jeder Pfad übernimmt Aktien-, Anleihe- und Inflationsentwicklung dieser Jahre in ihrer echten Reihenfolge; die oben genannten Rendite-, Volatilitäts- und Inflationsannahmen werden in diesem Modus nicht verwendet. Das Ergebnis ist deterministisch: dieselben Eingaben liefern denselben Wert. ${strategyClause} Zur Besteuerung siehe „Grenzen des Modells“.`
      : `This analysis is a historical backtest: no random draws, but ${runsLabel} replays of real market history from ${simulation.historicalFirstYear} to ${simulation.historicalLastYear} — one per available start year. Each path takes the equity, bond and inflation outcomes of those years in their actual order; the return, volatility and inflation assumptions quoted elsewhere are not used in this mode. The result is deterministic: identical inputs give an identical figure. ${strategyClause} For taxes see "Limits of the Model".`
    : isGerman
      ? `Die Analyse basiert auf einer Monte-Carlo-Simulation mit ${runsLabel} Läufen. Marktrenditen werden als lognormalverteilte Zufallsgrößen mit einem Erwartungswert von ${fmtInputRate(assumptions.expectedReturn, 1, intlLocale)} p.a. und einer Volatilität von ${fmtInputRate(assumptions.returnVolatility, 1, intlLocale)} modelliert; die Inflation folgt einem Erwartungswert von ${fmtInputRate(assumptions.inflation, 1, intlLocale)} bei ${fmtInputRate(assumptions.inflationVolatility, 1, intlLocale)} Volatilität. Die Pfade stammen aus einem festen Zufallsstrom (${simulation.seedLabel || 'fester Startwert'}), damit Parameteränderungen vergleichbar bleiben. ${strategyClause} Zur Besteuerung siehe „Grenzen des Modells“.`
      : `The analysis is based on a Monte Carlo simulation with ${runsLabel} runs. Market returns are modelled as lognormally distributed random variables with an expected value of ${fmtInputRate(assumptions.expectedReturn, 1, intlLocale)} p.a. and a volatility of ${fmtInputRate(assumptions.returnVolatility, 1, intlLocale)}; inflation follows an expected value of ${fmtInputRate(assumptions.inflation, 1, intlLocale)} with ${fmtInputRate(assumptions.inflationVolatility, 1, intlLocale)} volatility. Paths come from one fixed random stream (${simulation.seedLabel || 'fixed seed'}) so that parameter changes stay comparable. ${strategyClause} For taxes see "Limits of the Model".`

  // Both market models describe the market; what the reader pays comes on top.
  const costs =
    assumptions.annualCostRate > 0
      ? isGerman
        ? ` Von jeder Jahresrendite gehen ${fmtInputRate(assumptions.annualCostRate, 2, intlLocale)} Fonds- und Depotkosten ab.`
        : ` Fund and custody costs of ${fmtInputRate(assumptions.annualCostRate, 2, intlLocale)} are taken off every year's return.`
      : ''

  // How the printed euros relate to the simulated ones — per-path deflation in
  // real mode, exactly as the app does it.
  const units = buildEuroUnitCopy(content.units, content.locale).methodology
  const methodology = `${modelText}${costs} ${units}`

  /**
   * What the tax model really does. The old wording ("taxes are applied as a
   * flat rate; allowances and partial exemptions are not modelled") contradicted
   * the assumptions table two pages earlier, which lists exactly those figures —
   * so it is assembled from the parameters that were actually in force.
   */
  const taxParts: string[] = [
    isGerman
      ? `Kapitalerträge werden bei Realisierung mit ${capGains} besteuert`
      : `Capital gains are taxed on realisation at ${capGains}`,
  ]
  if (assumptions.taxAllowance > 0) {
    taxParts.push(
      isGerman
        ? `nach Abzug des Sparerpauschbetrags von ${money(assumptions.taxAllowance)} p.a. (${assumptions.householdType === 'couple' ? 'zusammenveranlagt' : 'einzelveranlagt'})`
        : `after the ${money(assumptions.taxAllowance)} annual Sparerpauschbetrag (${assumptions.householdType === 'couple' ? 'jointly assessed' : 'single'})`
    )
  }
  if (assumptions.equityFundExemption > 0) {
    taxParts.push(
      isGerman
        ? `und einer Teilfreistellung von ${fmtInputRate(assumptions.equityFundExemption, 0, intlLocale)}`
        : `and a ${fmtInputRate(assumptions.equityFundExemption, 0, intlLocale)} Teilfreistellung`
    )
  }
  // A switched-off pension is in no figure: its taxation is not described.
  const pensionTax = allPensionsSwitchedOff(content.expenses)
    ? ''
    : assumptions.pensionTaxablePortion > 0 && assumptions.pensionTaxRate > 0
      ? isGerman
        ? ` Die gesetzliche Rente wird zu ${fmtInputRate(assumptions.pensionTaxablePortion, 0, intlLocale)} als steuerpflichtig behandelt und mit ${fmtInputRate(assumptions.pensionTaxRate, 0, intlLocale)} belastet.`
        : ` The state pension is treated as ${fmtInputRate(assumptions.pensionTaxablePortion, 0, intlLocale)} taxable and charged at ${fmtInputRate(assumptions.pensionTaxRate, 0, intlLocale)}.`
      : isGerman
        ? ' Die gesetzliche Rente wird in diesem Plan nicht besteuert.'
        : ' The state pension is left untaxed in this plan.'
  // Which pension pays contributions, and how much, is the plan's own entry.
  const contributions = content.expenses.scheduledFlows
    .filter((flow) => pensionInsuranceRate(flow) > 0)
    .map((flow) => {
      const rate = fmtInputRate(pensionInsuranceRate(flow), 1, intlLocale)
      return isGerman
        ? ` Von „${flow.name}“ gehen ${rate} Kranken- und Pflegebeiträge ab.`
        : ` Health and care contributions take ${rate} off “${flow.name}”.`
    })
    .join('')
  const advance = assumptions.advanceTaxBaseRate > 0
  const advanceRate = fmtInputRate(assumptions.advanceTaxBaseRate, 2, intlLocale)
  const advanceTax = !advance
    ? ''
    : isGerman
      ? ` Die Vorabpauschale wird jedes Jahr mit einem Basiszins von ${advanceRate} angesetzt und beim Verkauf angerechnet.`
      : ` The Vorabpauschale is charged every year at a base rate of ${advanceRate} and credited on sale.`
  const taxMissing = isGerman
    ? ` Für Kapitalerträge und pauschale Rentenbesteuerung bleiben ${advance ? 'Progression und Kirchensteuer' : 'Progression, Kirchensteuer und Vorabpauschale'} unberücksichtigt.`
    : ` Progressive rates on capital gains or flat-rate pensions${advance ? ' and church tax' : ', church tax and the Vorabpauschale'} are not modelled.`
  const taxLimitation = `${taxParts.join(', ')}.${advanceTax}${pensionTax}${contributions}${taxMissing}`

  const marketLimitation = isHistorical
    ? isGerman
      ? `Die ${runsLabel} Pfade sind überlappende Ausschnitte einer einzigen Geschichte (${simulation.historicalFirstYear}–${simulation.historicalLastYear}) und damit nicht unabhängig; reicht ein Pfad über das Ende der Reihe hinaus, wird sie zyklisch fortgesetzt.`
      : `The ${runsLabel} paths are overlapping windows on one single history (${simulation.historicalFirstYear}–${simulation.historicalLastYear}) and are therefore not independent; a path that outruns the record wraps back to its start.`
    : isGerman
      ? 'Renditen und Inflation werden als unabhängig gezogen; historische Autokorrelation und Sequenzrisiken im Übergangsjahr werden nicht nachgebildet.'
      : 'Returns and inflation are drawn independently; historical autocorrelation and sequence-of-returns effects around the transition year are not reproduced.'

  const basis = money(content.finances.initialCostBasis)
  const cost = content.finances.initialCostBasis
  const returnLabel =
    cost > 0 ? fmtRatioPercent((content.finances.currentAssets - cost) / cost, 2, intlLocale) : '—'
  const costBasisLimitation = isGerman
    ? `Der Anschaffungswert des Startdepots beträgt ${basis} (Buchgewinn oder -verlust: ${returnLabel}). Das Modell verteilt ihn anteilig auf jeden Verkauf. Die tatsächliche Reihenfolge einzelner Käufe (FIFO) und Verlustverrechnungstöpfe bleiben unberücksichtigt.`
    : `The starting portfolio has a cost basis of ${basis} (unrealised return: ${returnLabel}). Each sale receives a proportional share of that cost. The model omits individual tax lots (FIFO) and loss carryforwards.`

  // The horizon is a choice, so say how many people it is too short for.
  const beyond = longevityBeyond(profile.person.currentAge, profile.person.horizonAge)
  const inHundred = (value: number) =>
    value > 0 ? String(value) : isGerman ? 'weniger als 1' : 'fewer than 1'
  const longevity = !beyond
    ? []
    : [
        isGerman
          ? `Den ${beyond.birthday}. Geburtstag erleben ${inHundred(beyond.women)} von 100 Frauen und ${inHundred(beyond.men)} von 100 Männern heutigen Alters (Destatis, Sterbetafel ${LIFE_TABLE_PERIOD}).`
          : `Of 100 people of the present age, ${inHundred(beyond.women)} women and ${inHundred(beyond.men)} men reach ${beyond.birthday} (Destatis life table ${LIFE_TABLE_PERIOD}).`,
      ]

  const limitations = isGerman
    ? [
        marketLimitation,
        taxLimitation,
        costBasisLimitation,
        'Renten steigen nur so, wie im Plan eingetragen; andere Rentenanpassungen ändern die Ergebnisse.',
        'Ausgaben folgen der Inflationsannahme; Pflegekosten oder einmalige Sonderausgaben sind nur enthalten, soweit sie erfasst wurden.',
        ...longevity,
      ]
    : [
        marketLimitation,
        taxLimitation,
        costBasisLimitation,
        'Pensions only rise as entered in the plan; different indexation would change the outcome.',
        'Spending is indexed with the inflation assumption; care costs and one-off items are only included where they were entered.',
        ...longevity,
      ]

  const pathsWord = isHistorical
    ? isGerman
      ? 'Startjahre'
      : 'start years'
    : isGerman
      ? 'Läufe'
      : 'runs'
  // One definition, one wording — see `firstYearWithdrawalRate`.
  const withdrawalRate = isGerman
    ? `Was das Depot im ersten Ruhestandsjahr auszahlt (nach Renten und anderen Einnahmen, einschließlich der Steuern auf realisierte Kursgewinne), geteilt durch das Depot zu Beginn dieses Jahres; beides Mittelwerte über alle ${pathsWord}.`
    : `What the portfolio pays out in the first retirement year (after pensions and other income, including the tax on realised gains), divided by the portfolio at the start of that year; both means across all ${pathsWord}.`
  // One definition, one wording — see `computeBridgeAnalysis`.
  const bridge = isGerman
    ? `Die Ruhestandsjahre vor Beginn der Hauptrente (der gesetzlichen Rente, sofern der Plan sie berücksichtigt, sonst der größten Rente). Der Überbrückungsbedarf ist die Summe dessen, was das Depot in diesen Jahren auszahlt, im Mittel der ${pathsWord}; andere Einnahmen sind bereits abgezogen.`
    : `The retirement years before the main pension starts (the statutory pension where the plan counts it, otherwise the largest pension). The bridge need is the sum of what the portfolio pays out in those years, as the mean across ${pathsWord}; other income is already netted.`
  const planScore = planScoreGlossary(profile.success.components, isGerman ? 'de' : 'en')

  return { methodology, units, successRate, planScore, withdrawalRate, bridge, limitations }
}
