'use client'

import { memo, useCallback, useMemo, type MouseEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { reportedBudget } from '@/lib/simulation/budgetBreakdown'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { Check, CircleAlert, LoaderCircle, RotateCw } from 'lucide-react'
import type { SimulationResults } from '@/types'
import { buildCompactKpis, type CompactKpis } from '@/components/simulation-compact/metrics'
import { useMoney } from '@/lib/hooks/useMoney'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useSimulationLoading, useSimulationStore } from '@/lib/stores/simulationStore'
import { AnimatedNumber } from './AnimatedNumber'
import { moneyDeltaTone } from './savedDelta'
import { budgetIntent, outcomeIntent, useDraftReview } from './DraftReviewProvider'
import { Skeleton } from './Skeleton'
import { useRunStatus, type RunStatus, type projectionIssue } from './useRunStatus'
import { useSavedPlanResults } from './useSavedPlanResults'
import { useSavedSuccessDelta, useSuccessDeltaSizers } from './useSavedSuccessDelta'
import { useUsableStoreResults } from './useUsableResults'
import { useDockPinned } from './useWorkspaceUiStore'

/**
 * The figures of the always-visible result area, shared by its two forms:
 * the head (top of the canvas) and the dock (pinned under the bar). They
 * read the store's results directly — never a deferred copy — so they are
 * the first thing to update when a run lands; the charts follow.
 *
 * Both forms can be mounted at once, but only one is the result surface in
 * view (`dockPinned`). That one carries the contract's test ids
 * (`success-pill`, `success-delta`, `end-assets`, `run-status`,
 * `run-button`); the other prefixes them with its own name (`head-…`,
 * `dock-…`), so an id always names exactly one element — the one on screen.
 */
export type ResultSurface = 'head' | 'dock'

/**
 * Reserves a delta slot's width in the device's own font: an invisible copy
 * of the widest reading the slot is built for, stacked under the real delta.
 * A width in pixels fits one font only — the system font differs by platform,
 * and a chip that outgrows its slot moves everything beside it with the first
 * edit. `narrow` is the reading the phone's dock has room for (ws-frame.css).
 */
function SlotSizer({
  className,
  wide,
  narrow,
}: {
  className: string
  wide: string
  narrow: string
}) {
  return (
    <>
      <span className={`${className} ws-figure-sizer`} data-size="wide" aria-hidden="true">
        {wide}
      </span>
      <span className={`${className} ws-figure-sizer`} data-size="narrow" aria-hidden="true">
        {narrow}
      </span>
    </>
  )
}

export function useFigureId(surface: ResultSurface): (id: string) => string {
  const pinned = useDockPinned()
  const inView = pinned ? surface === 'dock' : surface === 'head'
  return useCallback((id: string) => (inView ? id : `${surface}-${id}`), [inView, surface])
}

/** As with the figures, only the surface in view announces the failure. */
export function ProjectionNotice({
  surface,
  issue,
  busy,
}: {
  surface: ResultSurface
  issue: NonNullable<ReturnType<typeof projectionIssue>>
  busy: boolean
}) {
  const t = useTranslations('workspace.dock')
  const id = useFigureId(surface)
  const active = useDockPinned() === (surface === 'dock')
  return (
    <div
      className={`ws-${surface}-issue`}
      data-testid={id('projection-issue')}
      role={active && !busy ? 'alert' : undefined}
    >
      <CircleAlert size={18} aria-hidden="true" />
      {surface === 'dock' ? (
        <span>{busy ? t('retrying') : t(issue)}</span>
      ) : (
        <div>
          <strong>{busy ? t('retrying') : t(issue)}</strong>
          <span>{t(issue === 'missing' ? 'missingHint' : 'outdatedHint')}</span>
        </div>
      )}
    </div>
  )
}

export interface ResultFigureData {
  results: SimulationResults | null
  kpis: CompactKpis | null
  /** Unrounded share in percent, including rare outcomes near 0 and 100. */
  rate: number | null
  /** Median end assets in the unit the € switch selects, whole euros. */
  end: number | null
}

/** The current result's headline figures (urgent: straight from the store). */
export function useResultFigures(): ResultFigureData {
  const results = useUsableStoreResults()
  const displayReal = useDisplayReal()
  const kpis = useMemo(
    () => (results ? buildCompactKpis(results.params, results, { displayReal }) : null),
    [results, displayReal]
  )
  return {
    results,
    kpis,
    rate: results?.successRate ?? null,
    end: kpis ? Math.round(kpis.medianEndWealth) : null,
  }
}

/** The delta is also an entry to the full side-by-side comparison. Use
 * the same budget-item checks as the change count before opening it. */
function useInspectChange() {
  const { open, keepAmountFocus } = useDraftReview()
  return {
    ...outcomeIntent,
    'aria-haspopup': 'dialog' as const,
    onMouseDown: keepAmountFocus,
    onClick: (event: MouseEvent<HTMLButtonElement>) =>
      open(event.currentTarget, undefined, 'outcome'),
  }
}

export function useRateFormat(): (value: number) => string {
  const locale = useLocale()
  return useCallback((value: number) => formatSimulationRate(value, locale), [locale])
}

// A tween should describe edits to the same working copy. A switch or
// a revert must paint the selected plan's actual value on its first frame.
function useFigureIdentity() {
  return useSimulationStore((state) => state.activePlanId + (state.isDirty ? '/draft' : '/saved'))
}

/** The headline shows the full result even when a smaller comparison
 * sample or another amount is open in the workspace below it. */
export const RateFigure = memo(function RateFigure({
  surface,
  results,
  stale,
}: {
  surface: ResultSurface
  results: SimulationResults | null
  stale: boolean
}) {
  const id = useFigureId(surface)
  const identity = useFigureIdentity()
  const formatRate = useRateFormat()
  const t = useTranslations('workspace.budgetResult')
  const { open, keepAmountFocus } = useDraftReview()
  const rate = results?.successRate ?? null
  const shared = {
    className: 'ws-figure ws-figure-rate',
    'data-testid': id('success-pill'),
    'data-value': rate === null ? undefined : String(rate),
  }
  const value =
    rate === null ? (
      <Skeleton width={72} height={20} />
    ) : (
      <AnimatedNumber key={identity} value={rate} format={formatRate} />
    )
  if (!results || rate === null || !reportedBudget(results)) return <span {...shared}>{value}</span>
  return (
    <button
      type="button"
      {...shared}
      {...budgetIntent}
      aria-haspopup="dialog"
      aria-label={t('inspectRate', { rate: formatRate(rate) })}
      title={t('inspectRate', { rate: formatRate(rate) })}
      disabled={stale}
      onMouseDown={keepAmountFocus}
      onClick={(event) => open(event.currentTarget, undefined, 'budget')}
    >
      {value}
    </button>
  )
})

/**
 * The delta chip against the saved plan. Its slot is always there and keeps
 * its width, so nothing beside it moves when the plan turns dirty.
 */
export const RateDelta = memo(function RateDelta({ surface }: { surface: ResultSurface }) {
  const t = useTranslations('workspace')
  const id = useFigureId(surface)
  const delta = useSavedSuccessDelta()
  const sizer = useSuccessDeltaSizers()
  const inspect = useInspectChange()
  return (
    <span className="ws-figure-slot" data-slot="rate-delta">
      <SlotSizer className="ws-figure-delta ds-delta" wide={sizer.wide} narrow={sizer.narrow} />
      {delta.text && (
        <button
          type="button"
          {...inspect}
          className={`ws-figure-delta ds-delta ds-delta--${delta.tone} ws-delta-button`}
          aria-label={t('outcome.inspectRate', { change: delta.text })}
          title={t('outcome.title')}
          data-testid={id('success-delta')}
          data-value={delta.delta ?? undefined}
          data-pending={delta.pending ? 'true' : undefined}
        >
          <span className="ws-points">{delta.text}</span>
          {surface === 'dock' && (
            <span className="ws-points-short" aria-hidden="true">
              {delta.short}
            </span>
          )}
        </button>
      )}
    </span>
  )
})

/** Median end assets, compact ("2,21 Mio €"). */
export const EndFigure = memo(function EndFigure({
  surface,
  end,
}: {
  surface: ResultSurface
  end: number | null
}) {
  const id = useFigureId(surface)
  const identity = useFigureIdentity()
  const formatEnd = useMoney().compact
  return (
    <span
      className="ws-figure ws-figure-end"
      data-long={(surface === 'dock' && end !== null && formatEnd(end).length >= 12) || undefined}
      data-testid={id('end-assets')}
      data-value={end === null ? undefined : String(end)}
    >
      {end === null ? (
        <Skeleton width={72} height={18} />
      ) : (
        <AnimatedNumber key={identity} value={end} format={formatEnd} />
      )}
    </span>
  )
})

/**
 * The money deltas the slot keeps room for: "−1,88 Mio €" where there is
 * room, "−888 T€" in the phone's dock. Eights, the widest digit where a font
 * has no tabular figures.
 */
const WIDE_MONEY_DELTA = 1_880_000
const NARROW_MONEY_DELTA = 888_000

/** End assets against the saved plan: "+360 T€", in its own reserved slot. */
export const EndDelta = memo(function EndDelta({
  surface,
  end,
}: {
  surface: ResultSurface
  end: number | null
}) {
  const t = useTranslations('workspace')
  const id = useFigureId(surface)
  const money = useMoney()
  const inspect = useInspectChange()
  const saved = useSavedPlanResults()
  const draft = useUsableStoreResults()
  const age = draft?.ages.at(-1)
  const displayReal = useDisplayReal()
  const savedEnd = useMemo(
    () =>
      saved
        ? Math.round(buildCompactKpis(saved.params, saved, { displayReal }).medianEndWealth)
        : null,
    [saved, displayReal]
  )
  const savedAge = saved?.ages.at(-1)
  const sameUnits = !displayReal || !!saved?.assetPercentilesReal === !!draft?.assetPercentilesReal
  const compareDates = age !== undefined && savedAge !== undefined && age !== savedAge
  const delta =
    end !== null && savedEnd !== null && sameUnits && !compareDates ? end - savedEnd : null
  const text =
    delta === null
      ? null
      : delta === 0
        ? '±0'
        : `${delta > 0 ? '+' : '−'}${money.compact(Math.abs(delta))}`
  return (
    <span className="ws-figure-slot" data-slot="end-delta">
      <SlotSizer
        className="ws-figure-money-delta"
        wide={`−${money.compact(WIDE_MONEY_DELTA)}`}
        narrow={`−${money.compact(NARROW_MONEY_DELTA)}`}
      />
      {compareDates && end !== null ? (
        <button
          type="button"
          {...inspect}
          className="ws-figure-money-delta ws-delta-button"
          aria-label={t('outcome.inspectDates', { saved: savedAge, draft: age })}
          title={t('outcome.title')}
          data-tone="neutral"
          data-testid={id('end-age-change')}
        >
          {savedAge} → {age}
        </button>
      ) : (
        text !== null &&
        delta !== null && (
          <button
            type="button"
            {...inspect}
            className="ws-figure-money-delta ws-delta-button"
            aria-label={t('outcome.inspectEnd', { change: text })}
            title={t('outcome.title')}
            data-tone={moneyDeltaTone(delta)}
            data-testid={id('end-assets-delta')}
            data-value={delta}
          >
            {text}
          </button>
        )
      )}
    </span>
  )
})

const statusIcon = {
  running: LoaderCircle,
  updated: Check,
  stale: CircleAlert,
  empty: CircleAlert,
} as const

/**
 * Run status and Recalculate. Auto-run keeps results current and the engine
 * is seeded, so Recalculate is a quiet icon that only asks for attention
 * (and shows its label) when results are actually out of date. Not a live
 * region: the page's `ResultAnnouncer` speaks settled results.
 */
export const RunStatusFigure = memo(function RunStatusFigure({
  surface,
  status,
  needsRun,
  showLabel = false,
  retry = false,
}: {
  surface: ResultSurface
  status: RunStatus
  needsRun: boolean
  /** Spell the status out beside its icon (the head has the room). */
  showLabel?: boolean
  retry?: boolean
}) {
  const t = useTranslations('workspace')
  const id = useFigureId(surface)
  const loading = useSimulationLoading()
  const run = useSimulationStore((state) => state.runSimulation)
  const StatusIcon = statusIcon[status]
  return (
    <span className="ws-figure-run" data-needs-run={needsRun ? 'true' : undefined}>
      <span
        className="workspace-run-state ws-figure-status"
        data-state={status}
        data-testid={id('run-status')}
        title={t(`status.${status}`)}
      >
        <StatusIcon size={16} aria-hidden="true" />
        {/* The label keeps room for its two usual wordings (ws-frame.css), so
            the sentence beside it does not re-wrap while a run is in flight. */}
        <span
          className={showLabel ? 'ws-figure-status-label' : 'sr-only'}
          data-running={showLabel ? t('status.running') : undefined}
          data-updated={showLabel ? t('status.updated') : undefined}
        >
          {t(`status.${status}`)}
        </span>
      </span>
      <button
        type="button"
        className={`workspace-button ws-figure-run-button ${needsRun ? 'workspace-button-primary' : 'workspace-button-quiet'}`}
        data-testid={id('run-button')}
        data-needs-run={needsRun ? 'true' : undefined}
        disabled={loading}
        title={t(retry ? 'levers.planRetry' : 'calculateHint')}
        aria-label={retry ? t('dock.retry') : t('calculate')}
        onClick={(event) => {
          if (retry)
            event.currentTarget
              .closest<HTMLElement>('[data-result-dock], .ws-head-rate')
              ?.focus({ preventScroll: true })
          void run()
        }}
      >
        <RotateCw size={16} aria-hidden="true" />
        <span className="ws-run-label" aria-hidden="true">
          {t(retry ? 'dock.retry' : 'calculate')}
        </span>
      </button>
    </span>
  )
})

/** `useRunStatus()` for a surface that renders `RunStatusFigure`. */
export { useRunStatus }
