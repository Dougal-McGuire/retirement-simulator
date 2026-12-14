'use client'

import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { ArrowRight, ChevronDown } from 'lucide-react'
import type { ShortfallSummary } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { useUsableResults } from '../useUsableResults'
import { useWorkspace } from '../WorkspaceProvider'
import { useOpenStrategyBudget } from '../useOpenStrategyBudget'
import { fundingGapsByAge } from '../fundingGapsByAge'
import { FundingGapChart } from './FundingGapChart'
import './shortfallDetails.css'

function TypicalShortfall({ summary }: { summary: ShortfallSummary }) {
  const t = useTranslations('workspace.shortfalls')
  const format = useFormatter()
  const money = useMoney()
  const { medianFirstAge, medianMonthlyGapReal, medianAffectedYears } = summary
  if (medianFirstAge === null || medianMonthlyGapReal === null || medianAffectedYears === null) {
    return null
  }
  return (
    <div className="ws-gap-summary" data-testid="gap-typical">
      <p>{t('typical')}</p>
      <dl className="ws-shortfalls-metrics">
        <div>
          <dt>{t('firstAge')}</dt>
          <dd>{format.number(medianFirstAge)}</dd>
        </div>
        <div>
          <dt>{t('monthlyGap')}</dt>
          <dd>{money.withCents(medianMonthlyGapReal)}</dd>
        </div>
        <div>
          <dt>{t('duration')}</dt>
          <dd>{format.number(medianAffectedYears)}</dd>
        </div>
      </dl>
    </div>
  )
}

function AtHorizon({ summary, endAge }: { summary: ShortfallSummary; endAge: number }) {
  const t = useTranslations('workspace.shortfalls')
  if (!summary.affectedPaths) return null
  return (
    <p>
      {t('atHorizon', { count: summary.atHorizon, affected: summary.affectedPaths, age: endAge })}
    </p>
  )
}

export function ShortfallDetails() {
  const [expanded, setExpanded] = useState(false)
  const t = useTranslations('workspace.shortfalls')
  const money = useMoney()
  const { openEditor, scrollToSection } = useWorkspace()
  const openBudget = useOpenStrategyBudget()
  const coverage = useTranslations('workspace.coverage')
  const results = useUsableResults()
  const details = results?.shortfallDetails
  if (!results || !details) return null

  const { paths, funding, lifestyle, bequestOnlyPaths } = details
  const { endAge, legacyTargetReal, lifestyleFloorMonthlyReal } = results.params
  const timeline = expanded
    ? fundingGapsByAge(results.ages, results.depletionByAge, paths, funding.affectedPaths)
    : null
  return (
    <details
      className="ws-shortfalls"
      data-testid="shortfall-details"
      onToggle={(event) => {
        const details = event.currentTarget
        setExpanded(details.open)
        // The disclosure is usually at the foot of the screen. Reveal its
        // figures as soon as it opens, leaving the summary in reach.
        if (details.open) details.scrollIntoView({ block: 'start', behavior: 'instant' })
      }}
    >
      <summary>
        <ChevronDown size={16} aria-hidden="true" />
        <span>{t('title')}</span>
        <span className="ws-shortfalls-count">
          {t('fundingCount', { count: funding.affectedPaths, total: paths })}
        </span>
      </summary>
      <div className="ws-shortfalls-body">
        <section aria-labelledby="funding-shortfall-heading">
          <h3 id="funding-shortfall-heading">{t('fundingHeading')}</h3>
          <TypicalShortfall summary={funding} />
          {timeline && (
            <FundingGapChart
              currentAge={results.params.currentAge}
              timeline={timeline}
              ages={results.ages}
              paths={paths}
              byAge={funding.byAge}
            />
          )}
          <AtHorizon summary={funding} endAge={endAge} />
          <p>{t('fundingDefinition')}</p>
          {legacyTargetReal > 0 && (
            <p>
              {t('bequest', {
                count: bequestOnlyPaths,
                total: paths,
                target: money.full(legacyTargetReal, { cents: 'auto' }),
              })}
            </p>
          )}
          {funding.affectedPaths > 0 && (
            <button
              type="button"
              className="ws-text-link"
              data-testid="shortfall-to-levers"
              onClick={() => scrollToSection('levers', { focus: true })}
            >
              {t('seeLevers')} <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </section>
        <section aria-labelledby="lifestyle-shortfall-heading">
          <h3 id="lifestyle-shortfall-heading">{t('lifestyleHeading')}</h3>
          {lifestyle ? (
            <>
              <p>
                {t('lifestyleCount', {
                  count: lifestyle.affectedPaths,
                  total: paths,
                  target: money.full(lifestyleFloorMonthlyReal ?? 0, { cents: 'auto' }),
                })}
              </p>
              {lifestyle.affectedPaths > 0 && (
                <p>{t('lifestyleFunded', { count: details.fundedPathsBelowLifestyleFloor })}</p>
              )}
              <TypicalShortfall summary={lifestyle} />
              <AtHorizon summary={lifestyle} endAge={endAge} />
            </>
          ) : (
            <p>{t('noFloor')}</p>
          )}
          <div className="ws-shortfall-actions">
            <button
              type="button"
              className="ws-text-link"
              data-testid="shortfall-budget"
              onClick={openBudget}
            >
              {coverage('budget')} <ArrowRight size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ws-text-link"
              onClick={(event) =>
                openEditor(
                  { section: 'withdrawal', fieldId: 'planner-lifestyleFloorMonthlyReal' },
                  event.currentTarget
                )
              }
            >
              {t(lifestyle ? 'editFloor' : 'setFloor')} <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </section>
        {(funding.affectedPaths > 0 || (lifestyle?.affectedPaths ?? 0) > 0) && (
          <p className="ws-shortfalls-method">{t('method')}</p>
        )}
      </div>
    </details>
  )
}
