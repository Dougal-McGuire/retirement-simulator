'use client'

import { useMemo, useState } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useHydrated } from '@/lib/hooks/useHydrated'
import { useMoney } from '@/lib/hooks/useMoney'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { FanAgePicker, FanPlot } from '@/components/simulation-compact/FanTimeline'
import { buildFanGeometry, FAN_H, FAN_W } from '@/components/simulation-compact/fanGeometry'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import type { LandingExamples, LandingPreview } from './preview-data'

function PlanFacts({ plan }: { plan: LandingPreview }) {
  const t = useTranslations('landing.preview')
  const format = useFormatter()
  const locale = useLocale()
  const money = useMoney()
  const {
    currentAge,
    currentAssets,
    annualSavings,
    legacyTargetReal,
    rate,
    dashboardRuns,
    dashboardRate,
  } = plan
  const criteria = {
    age: plan.endAge,
    coverage: format.number(plan.requiredFunding, { style: 'percent' }),
  }
  return (
    <div data-testid="landing-sample" aria-live="polite">
      <dl className="lp-facts">
        <div>
          <dt>{t('start', { age: currentAge })}</dt>
          <dd>{money.full(currentAssets)}</dd>
        </div>
        <div>
          <dt>{t('savings')}</dt>
          <dd>{money.full(annualSavings)}</dd>
        </div>
        <div>
          <dt>{t('success')}</dt>
          <dd>{formatSimulationRate(rate, locale)}</dd>
        </div>
      </dl>
      <p className="lp-sample">
        <strong>{t('example', { preview: format.number(plan.runs) })}</strong>{' '}
        {legacyTargetReal > 0
          ? t('bequest', { ...criteria, target: money.full(legacyTargetReal) })
          : t('funded', criteria)}{' '}
        {t('runs', {
          runs: format.number(dashboardRuns),
          rate: formatSimulationRate(dashboardRate, locale),
        })}
      </p>
    </div>
  )
}

/** These example controls never edit the visitor's plan or display preference.
 * Keep a chosen age across households. Following retirement or the horizon
 * instead tracks the corresponding milestone in the newly selected plan. */
export function FanChartPreview({ examples }: { examples: LandingExamples }) {
  const t = useTranslations('landing.preview')
  const display = useTranslations('simulation.display')
  const chart = useTranslations('simulationCompact.chart')
  const money = useMoney()
  const format = useFormatter()
  const hydrated = useHydrated()
  const [profile, setProfile] = useState<keyof LandingExamples>('default')
  const [basis, setBasis] = useState<'nominal' | 'real'>('nominal')
  const [selection, setSelection] = useState<number | 'end' | null>('end')
  const plan = examples[profile]
  const { ages, retirementAge, legalRetirementAge, currentAge, endAge } = plan
  const series = plan[basis]
  const selected =
    selection === 'end'
      ? endAge
      : selection === null
        ? null
        : Math.max(currentAge, Math.min(endAge, selection))
  const reader = useYearCursor(ages, selected, retirementAge, (year) =>
    setSelection(year === endAge ? 'end' : year)
  )
  const geometry = useMemo(() => buildFanGeometry(ages, [series.p90]), [ages, series])
  const { age, index } = reader
  const low = series.p10[index]
  const median = series.p50[index]
  const high = series.p90[index]
  const milestones = [
    { key: 'retire', age: retirementAge, select: null },
    { key: 'pension', age: legalRetirementAge, select: legalRetirementAge },
    { key: 'end', age: endAge, select: 'end' },
  ] as const
  const outcomes = [
    { key: 'low', value: low },
    { key: 'median', value: median },
    { key: 'high', value: high },
  ] as const

  return (
    <figure className="lp-figure" aria-label={t('title')}>
      <div className="lp-fan" data-testid="landing-fan">
        <div className="lp-preview-controls">
          <div className="lp-profiles" role="group" aria-label={t('choose')}>
            {(['default', 'demo'] as const).map((id) => (
              <button
                key={id}
                type="button"
                disabled={!hydrated}
                data-testid={`landing-${id}`}
                aria-pressed={profile === id}
                onClick={() => {
                  reader.cancel()
                  setProfile(id)
                }}
              >
                {t(`profile.${id}`)}
              </button>
            ))}
          </div>
          <div className="lp-basis" role="group" aria-label={display('label')}>
            {(['nominal', 'real'] as const).map((id) => (
              <button
                key={id}
                type="button"
                disabled={!hydrated}
                data-testid={`landing-${id}`}
                aria-pressed={basis === id}
                onClick={() => {
                  reader.cancel()
                  setBasis(id)
                }}
              >
                <span className="lp-unit-name">{display(id)}</span>
                <span className="lp-unit-short" title={display(id)}>
                  {display(`${id}Short`)}
                </span>
              </button>
            ))}
          </div>
        </div>
        <PlanFacts plan={plan} />
        <div className="lp-fan-head">
          <p className="lp-fan-title">{t('yearEnd')}</p>
          <ul className="lp-fan-legend" aria-hidden="true">
            <li>
              <span className="lp-fan-key" data-key="median" />
              {t('outcomes.median.label')}
            </li>
            <li>
              <span className="lp-fan-key" data-key="outer" />
              {chart('bandOuter')}
            </li>
            <li>
              <span className="lp-fan-key" data-key="inner" />
              {chart('bandInner')}
            </li>
          </ul>
        </div>
        <p id="lp-chart-description" className="sr-only">
          {t('chartAlt', { runs: format.number(plan.runs), startAge: currentAge, endAge })}{' '}
          {display(basis)}
        </p>
        <FanPlot
          reader={reader}
          tableOpen={false}
          label={t('ageLabel')}
          disabled={!hydrated}
          descriptionId="lp-chart-description lp-balances"
          valueText={t('reading', { age, median: money.compact(median) })}
          geometry={geometry}
          dots={[{ value: series.p50[reader.cursor] }]}
          details={(i) => (
            <div className="ws-year-values">
              <strong>{t('endTitle', { age: ages[i] })}</strong>
              <div>
                {t('outcomes.median.label')} · {money.full(series.p50[i])}
              </div>
              <div>
                {money.compact(series.p10[i])} – {money.compact(series.p90[i])}
              </div>
            </div>
          )}
        >
          <svg viewBox={`0 0 ${FAN_W} ${FAN_H}`} preserveAspectRatio="none" aria-hidden="true">
            {geometry.gridLines.map(({ value, y }) => (
              <line
                key={value}
                x1={0}
                x2={FAN_W}
                y1={y}
                y2={y}
                stroke="var(--ui-border)"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={geometry.band(series.p10, series.p90)} fill="var(--viz-seq-1)" />
            <path d={geometry.band(series.p20, series.p80)} fill="var(--viz-seq-2)" />
            {[retirementAge, legalRetirementAge].map((marker) => (
              <line
                key={marker}
                x1={geometry.ageX(marker)}
                x2={geometry.ageX(marker)}
                y1={0}
                y2={FAN_H}
                stroke={marker === retirementAge ? 'var(--viz-seq-5)' : 'var(--ui-muted)'}
                strokeDasharray={marker === retirementAge ? undefined : '4 3'}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path
              d={geometry.line(series.p50)}
              fill="none"
              stroke="var(--viz-seq-5)"
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {geometry.gridLines.map(({ value, topPct }) => (
            <span key={value} className="lp-fan-ylabel" style={{ top: topPct }}>
              {money.axis(value)}
            </span>
          ))}
          <span
            className="lp-fan-marker"
            data-marker="retirement"
            style={{ left: geometry.agePct(retirementAge) }}
          >
            {chart('retirementMarker', { age: retirementAge })}
          </span>
          <span
            className="lp-fan-marker"
            data-marker="pension"
            style={{ left: geometry.agePct(legalRetirementAge) }}
          >
            {chart('pensionMarker', { age: legalRetirementAge })}
          </span>
        </FanPlot>
        <fieldset className="lp-jump" disabled={!hydrated} aria-label={t('jump')}>
          <FanAgePicker reader={reader} />
          <div className="lp-milestones">
            {milestones.map(({ key, age: year, select }) => (
              <button
                type="button"
                key={key}
                disabled={!hydrated}
                data-testid={`landing-${key}`}
                aria-pressed={year === age}
                onClick={() => {
                  reader.cancel()
                  setSelection(select)
                }}
              >
                {t(`milestones.${key}`, { age: year })}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <section className="lp-outcomes" aria-labelledby="lp-outcomes-title">
        <h2 id="lp-outcomes-title" className="lp-outcomes-title">
          {t('endTitle', { age })}
        </h2>
        <ul id="lp-balances">
          {outcomes.map(({ key, value }) => (
            <li key={key}>
              <span className="lp-outcome-label">{t(`outcomes.${key}.label`)}</span>
              <strong className="lp-outcome-value">{money.compact(value)}</strong>
              <span className="lp-outcome-body">
                {key === 'high' && age === endAge && low > 0
                  ? t('outcomes.high.ratio', {
                      ratio: format.number(high / low, { maximumFractionDigits: 0 }),
                    })
                  : t(`outcomes.${key}.body`)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </figure>
  )
}
