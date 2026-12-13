'use client'

import { memo, useMemo } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { generateRecommendations } from '@/lib/insights/recommendations'
import { selectProjectionIssue } from '@/components/workspace/useRunStatus'
import { areSimulationParamsEqual } from '@/lib/simulation/planInsights'
import { usePlanUndo } from '@/components/workspace/PlanUndo'
import { useSimulationStore, useUpdateParams } from '@/lib/stores/simulationStore'
import { useUsableResults } from '@/components/workspace/useUsableResults'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { resolveEuroUnit } from '@/lib/pdf-generator/euroUnit'

/**
 * "Empfehlungen" in the Stellschrauben section: advice derived from this plan,
 * one hairline row each. Recommendations are generated from the parameters
 * the shown result was computed for, so a slider drag re-derives them once
 * per result rather than once per step.
 *
 * No success-rate figure is attached to a recommendation: what a lever does
 * to this plan is *measured* in the lever list right above (`LeverImpactList`).
 * The "+13–17 pts" chips that used to sit here came from a formula and
 * contradicted those measurements.
 */
export const RecommendationList = memo(function RecommendationList() {
  const t = useTranslations('recommendations')
  const locale = useLocale()
  const tl = useTranslations('workspace.levers')
  const updateParams = useUpdateParams()
  const runWithUndo = usePlanUndo()
  const latest = useUsableResults()
  // The result is deferred and can still describe a previous draft while
  // a new calculation is pending or has failed. Do not quote its figures.
  const current = useSimulationStore(
    (state) => !!latest && areSimulationParamsEqual(state.params, latest.params)
  )
  const blocked = useSimulationStore(selectProjectionIssue)
  const results = current ? latest : null
  const displayReal = useDisplayReal()
  const glidePathEnabled = useSimulationStore((state) => state.params.glidePathEnabled)

  /**
   * "Consider volatility reduction" used to be advice with no address. It maps
   * exactly onto the allocation glide path, so the row offers to switch it on
   * — one click, undoable, and the page re-simulates immediately. It is the
   * only glide-path action on the page.
   */
  const enableGlidePath = () => {
    runWithUndo(
      {
        testId: 'glide-path-toast',
        message: t('items.reduceVolatility.applied'),
        undoLabel: t('items.reduceVolatility.undo'),
      },
      () => updateParams({ glidePathEnabled: true })
    )
  }

  // Bodies quote this plan's own figures, so they are produced in the reader's
  // language rather than looked up by sentence — see `generateRecommendations`.
  // The derived bridge need follows the Nominal / Heutige € switch, resolved
  // exactly as the PDF export resolves it.
  const recommendations = useMemo(() => {
    if (!results) return []
    const unit = resolveEuroUnit(results, displayReal).applied
    return generateRecommendations(results.params, results, locale === 'de' ? 'de' : 'en', {
      unit,
    })
  }, [results, locale, displayReal])

  return (
    <section
      className="ws-levers-group"
      aria-labelledby="levers-recommendations-title"
      data-testid="recommendations"
    >
      <header className="ws-levers-head">
        <h3 id="levers-recommendations-title" className="ws-levers-title">
          {t('title')}
        </h3>
      </header>
      <p className="ws-levers-lede">{t('subtitle')}</p>

      {blocked ? (
        <p className="ws-levers-empty">{tl('noAdvice')}</p>
      ) : !results ? (
        <div className="ws-levers-list" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="ws-levers-row-skeleton">
              <span className="ws-skeleton" style={{ width: '40%' }} />
              <span className="ws-skeleton" style={{ width: '75%' }} />
            </div>
          ))}
        </div>
      ) : recommendations.length === 0 ? (
        <p className="ws-levers-empty">{t('none')}</p>
      ) : (
        <ul className="ws-levers-list">
          {recommendations.map((rec) => (
            <li key={rec.id} className="ws-levers-rec" data-recommendation={rec.id}>
              <div className="ws-levers-rec-head">
                <p className="ws-levers-row-name">{rec.title}</p>
              </div>
              <p className="ws-levers-rec-body">{rec.body}</p>
              <div className="ws-levers-rec-foot">
                <p className="ws-levers-rec-meta">
                  {rec.category} · {t(`impact.${rec.impact.toLowerCase()}`)}
                </p>
                {rec.id === 'reduceVolatility' && !glidePathEnabled && (
                  <button
                    type="button"
                    className="ws-levers-button"
                    data-testid="recommendation-enable-glide-path"
                    onClick={enableGlidePath}
                  >
                    {t('items.reduceVolatility.action')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
})
