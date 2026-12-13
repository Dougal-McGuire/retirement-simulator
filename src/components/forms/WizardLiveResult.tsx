'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { ChevronDown, Loader2 } from 'lucide-react'
import type { SimulationParams, SimulationResults } from '@/types'
import { InfoTip } from '@/components/ui/info-tip'
import { EuroDisplay } from '@/components/workspace/EuroDisplay'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useSimulationParams } from '@/lib/stores/simulationStore'
import { isPreviewable } from '@/lib/validation/fieldValidation'
import { useMoney } from '@/lib/hooks/useMoney'
import { effectiveRunCount } from '@/lib/simulation/context'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { WizardProjection } from './WizardProjection'

// The dashboard runs the full plan. Historical mode always uses the record.
export function setupPreviewRuns(runs: number) {
  return Math.min(runs, 300)
}
const DEBOUNCE_MS = 450

interface Preview {
  source: SimulationParams
  results: SimulationResults | null
}

/** The wizard suspends auto-run. Keep the last preview tied to its own ages,
 * money basis and path count while a new set of assumptions is computing. */
export function WizardLiveResult({ invalid, step }: { invalid: boolean; step: string }) {
  const t = useTranslations('setup.liveResult')
  const chart = useTranslations('simulationCompact.chart')
  const locale = useLocale()
  const format = useFormatter()
  const params = useSimulationParams()
  const displayReal = useDisplayReal()
  const money = useMoney()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [expanded, setExpanded] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const returnTo = useRef<number | null>(null)
  const ready = !invalid && isPreviewable(params)
  const current = preview?.source === params
  const results = ready ? preview?.results : null
  const pending = ready && !current
  const failed = ready && current && !results

  // The phone summary is sticky but the expanded chart scrolls normally.
  // Reveal the whole chart from any row, then put that row back on close.
  useLayoutEffect(() => {
    returnTo.current = null
    setExpanded(false)
  }, [step])
  useLayoutEffect(() => {
    const top = returnTo.current
    if (top === null) return
    if (expanded) {
      const rect = panel.current?.getBoundingClientRect()
      if (rect && (rect.top < 0 || rect.bottom > window.innerHeight - 80)) {
        panel.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
    } else {
      window.scrollTo({ top, behavior: 'instant' })
      returnTo.current = null
    }
  }, [expanded])

  useEffect(() => {
    if (!ready || current) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const { runSimulationInClient } = await import('@/lib/simulation/workerClient')
        if (cancelled) return
        const results = await runSimulationInClient({
          ...params,
          simulationRuns: setupPreviewRuns(params.simulationRuns),
        })
        if (!cancelled) setPreview({ source: params, results })
      } catch {
        if (!cancelled) setPreview({ source: params, results: null })
      }
    }, DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [ready, current, params])

  const real = displayReal && !!results?.assetPercentilesReal
  const series = real ? results?.assetPercentilesReal : results?.assetPercentiles
  const basis = chart(real ? 'real' : 'nominal')
  const end = series?.p50.at(-1)
  const historical = results?.params.marketModel === 'historical'
  const runs = results ? format.number(effectiveRunCount(results.params)) : ''
  const message = invalid ? t('invalid') : !ready ? t('needsAssets') : failed ? t('error') : null
  return (
    <aside
      ref={panel}
      className="setup-live"
      data-testid="wizard-live-result"
      data-expanded={expanded && !!results}
      data-success-rate={results?.successRate ?? ''}
      aria-label={t('label')}
      aria-busy={pending}
    >
      <div className="setup-live-head">
        <strong>{t('label')}</strong>
        {pending ? (
          <span className="setup-live-state">
            <Loader2 className="animate-spin" size={14} aria-hidden="true" />
            {t('computing')}
          </span>
        ) : (
          results && (
            <span className="setup-live-state">
              {t(historical ? 'historical' : 'paths', { runs })}
            </span>
          )
        )}
        {results && (
          <InfoTip
            side="bottom"
            label={t('label')}
            content={t(historical ? 'historicalNote' : 'note', { runs })}
          />
        )}
      </div>
      {message ? (
        <div className="setup-live-error" role="status">
          {message}
          {failed && (
            <button type="button" className="workspace-button" onClick={() => setPreview(null)}>
              {t('retry')}
            </button>
          )}
        </div>
      ) : (
        <>
          <dl className="setup-live-numbers" aria-live="polite" aria-atomic="true">
            <div>
              <dt>{t('successRate')}</dt>
              <dd data-testid="wizard-live-success">
                {results ? formatSimulationRate(results.successRate, locale) : '—'}
              </dd>
            </div>
            <div>
              <dt>
                {t('medianEnd', { age: results?.params.endAge ?? params.endAge })}
                <span className="sr-only"> · {basis}</span>
              </dt>
              <dd
                data-testid="wizard-live-median"
                data-value={end === undefined ? undefined : Math.round(end)}
                title={end === undefined ? undefined : money.full(end)}
              >
                {end === undefined ? '—' : money.compact(end)}
              </dd>
            </div>
          </dl>
          <div className="setup-live-foot">
            {results && !results.assetPercentilesReal ? (
              <span>{basis}</span>
            ) : (
              <EuroDisplay testId="setup-euro" />
            )}
            <button
              type="button"
              className="setup-show-chart"
              aria-expanded={expanded}
              aria-controls="setup-preview-chart"
              disabled={!results}
              onClick={() => {
                if (!expanded) returnTo.current = window.scrollY
                setExpanded((open) => !open)
              }}
            >
              {t(expanded ? 'hide' : 'show')} <ChevronDown size={16} aria-hidden="true" />
            </button>
          </div>
          <div id="setup-preview-chart">
            {results && series && (
              <WizardProjection results={results} series={series} basis={basis} />
            )}
          </div>
        </>
      )}
    </aside>
  )
}
