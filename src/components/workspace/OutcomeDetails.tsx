'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useRef, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { planDisplayName } from '@/lib/plans/planName'
import { useActivePlan, useSimulationStore } from '@/lib/stores/simulationStore'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { simulationContextOf } from '@/lib/stores/useSimulationContext'
import { formatSimulationRate, formatCompactPointChange } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import type { SimulationResults } from '@/types'
import { EuroDisplay } from './EuroDisplay'
import { reviewIntent } from './DraftReviewProvider'
import { moneyDeltaTone, savedDeltaTone, type SavedDeltaTone } from './savedDelta'
import { outcomeDifferences } from './outcomeDifferences'
import { useUsableStoreResults } from './useUsableResults'
import { useSavedComparison } from './useSavedPlanResults'
import { selectProjectionIssue, selectResultsStale } from './useRunStatus'
import './outcome-details.css'

interface PairProps {
  metric: 'ends' | 'median' | 'p10' | 'rate' | 'goal'
  label: string
  values: { saved: number; draft: number; change?: number }
  age?: number
  change?: string
  tone?: SavedDeltaTone
  saved: ReactNode
  draft: ReactNode
}

/** Each amount retains its column name when read without the visual key. */
function Pair({ metric, label, values, age, change, tone, saved, draft }: PairProps) {
  const t = useTranslations('workspace.review')
  return (
    <div
      className="outcome-pair"
      data-testid={`outcome-${metric}`}
      data-age={age}
      data-saved={values.saved}
      data-draft={values.draft}
      data-change={values.change}
    >
      <dt>
        <span>{label}</span>
        {change && <strong data-tone={tone}>{change}</strong>}
      </dt>
      <dd>
        <span className="sr-only">{t('saved')} </span>
        {saved}
      </dd>
      <dd>
        <span className="sr-only">{t('draft')} </span>
        {draft}
      </dd>
    </div>
  )
}

type Amounts = { saved: number; draft: number; change?: number }
function Balance({
  metric,
  values,
  label,
  age,
}: Pick<PairProps, 'label' | 'age' | 'metric'> & { values: Amounts }) {
  const money = useMoney()
  return (
    <Pair
      metric={metric}
      age={age}
      label={label}
      values={values}
      change={values.change === undefined ? undefined : money.signed(values.change)}
      tone={values.change === undefined ? undefined : moneyDeltaTone(values.change)}
      saved={money.full(values.saved, { cents: metric === 'goal' ? 'auto' : false })}
      draft={money.full(values.draft, { cents: metric === 'goal' ? 'auto' : false })}
    />
  )
}

function Comparison({
  saved,
  draft,
  real,
}: {
  saved: SimulationResults
  draft: SimulationResults
  real: boolean
}) {
  const t = useTranslations('workspace.outcome')
  const review = useTranslations('workspace.review')
  const points = useTranslations('planDashboard.scenarios')
  const locale = useLocale()
  const before = simulationContextOf(saved.params, saved)
  const after = simulationContextOf(draft.params, draft)
  const difference = outcomeDifferences(saved, draft, real)
  const change = after.successRate - before.successRate
  const context = (run: typeof before) => (
    <>
      {formatSimulationRate(run.successRate, locale)}
      <small>
        {t(run.marketModel === 'historical' ? 'years' : 'paths', {
          count: run.successCount,
          total: run.effectiveRuns,
        })}
      </small>
    </>
  )
  const target = before.legacyTargetReal > 0 || after.legacyTargetReal > 0
  return (
    <>
      <div className="outcome-key" aria-hidden="true">
        <span>
          {review('saved')}{' '}
          <strong>
            {before.firstAge}–{before.lastAge}
          </strong>
        </span>
        <span>
          {review('draft')}{' '}
          <strong>
            {after.firstAge}–{after.lastAge}
          </strong>
        </span>
      </div>
      <p className="sr-only">
        {t('periods', {
          from: before.firstAge,
          to: before.lastAge,
          start: after.firstAge,
          end: after.lastAge,
        })}
      </p>
      <dl>
        <Pair
          metric="rate"
          label={t('success')}
          values={{ saved: before.successRate, draft: after.successRate, change }}
          tone={savedDeltaTone(change)}
          change={points('deltaPoints', { value: formatCompactPointChange(change, locale) })}
          saved={context(before)}
          draft={context(after)}
        />
        {target && (
          <Balance
            metric="goal"
            label={t('target')}
            values={{ saved: before.legacyTargetReal, draft: after.legacyTargetReal }}
          />
        )}
        {!difference.sameEnd && (
          <Balance metric="ends" label={t('ends')} values={difference.ends} />
        )}
        {difference.age !== null && difference.median && difference.p10 && (
          <>
            <Balance
              metric="median"
              label={t('median', { age: difference.age })}
              age={difference.age}
              values={difference.median}
            />
            <Balance
              metric="p10"
              label={t('p10', { age: difference.age })}
              age={difference.age}
              values={difference.p10}
            />
          </>
        )}
      </dl>
      {!difference.sameEnd && (
        <p className="outcome-note">
          {difference.age === null ? t('noOverlap') : t('shared', { age: difference.age })}
        </p>
      )}
    </>
  )
}

interface Props {
  trigger: HTMLButtonElement | null
  close: () => void
  review: () => void
}

export function OutcomeDetails({ trigger, close, review }: Props) {
  const t = useTranslations('workspace.outcome')
  const labels = useTranslations('workspace.review')
  const plans = useTranslations('plans')
  const units = useTranslations('simulationCompact.chart')
  const plan = useActivePlan()
  const { result: saved, retry } = useSavedComparison()
  const draft = useUsableStoreResults()
  const stale = useSimulationStore(selectResultsStale)
  const problem = useSimulationStore(selectProjectionIssue)
  const run = useSimulationStore((state) => state.runSimulation)
  const canCompareReal = !!saved?.assetPercentilesReal && !!draft?.assetPercentilesReal
  const real = useDisplayReal() && canCompareReal
  const openingReview = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        className="outcome-details"
        data-testid="outcome-details"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          title.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (openingReview.current) return
          const fallback = document.querySelector<HTMLElement>('[data-testid="plan-menu-trigger"]')
          const target =
            trigger?.getClientRects().length && !trigger.closest('[inert]') ? trigger : fallback
          target?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1}>
            {t('title')}
          </DialogTitle>
          <DialogDescription>
            {plan && <span>{planDisplayName(plan, plans)}</span>}
            <span className={canCompareReal ? 'sr-only' : undefined}>
              {units(real ? 'real' : 'nominal')}
            </span>
          </DialogDescription>
          {canCompareReal && <EuroDisplay testId="outcome-unit" />}
        </DialogHeader>
        <div className="outcome-scroll" role="region" aria-label={t('values')} tabIndex={0}>
          {!stale && saved && draft ? (
            <Comparison saved={saved} draft={draft} real={real} />
          ) : (
            <div className="outcome-wait">
              <p role="status">
                {problem
                  ? t('interrupted')
                  : retry
                    ? labels('savedInterrupted')
                    : labels('calculating')}
              </p>
              {(problem || retry) && (
                <button
                  className="workspace-button"
                  type="button"
                  onClick={() => {
                    title.current?.focus({ preventScroll: true })
                    if (problem) void run()
                    else retry?.()
                  }}
                >
                  {labels('retrySaved')}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="outcome-actions">
          <button
            type="button"
            className="workspace-button"
            onClick={close}
            data-testid="outcome-close"
          >
            {labels('close')}
          </button>
          <button
            type="button"
            className="workspace-button workspace-button-primary"
            data-testid="outcome-review"
            {...reviewIntent}
            onClick={() => {
              openingReview.current = true
              review()
            }}
          >
            {t('review')}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
