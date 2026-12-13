'use client'

import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronDown } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useSimulationStore, usePlanIsDirty } from '@/lib/stores/simulationStore'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import type { SimulationResults } from '@/types'
import { useWorkspace } from './WorkspaceProvider'
import { useOpenStrategyBudget } from './useOpenStrategyBudget'
import { selectProjectionIssue, selectResultsStale } from './useRunStatus'
import { useUsableStoreResults } from './useUsableResults'
import { useSavedComparison } from './useSavedPlanResults'
import { useYearCursor } from './useYearCursor'
import { YearStepper, useYearSelection } from './YearStepper'
import { coverageAt, spendingCoverage, sharedAge, type Coverage } from './coverage'
import { CoveragePlot } from './CoveragePlot'
import './coverage.css'

interface Inspection {
  current: Coverage
  results: SimulationResults
  close: () => void
  budget: () => void
  cashflow: (age: number) => void
}

function Reading({
  label,
  series,
  age,
  baseline = false,
}: {
  label: string
  series: Coverage
  age: number
  baseline?: boolean
}) {
  const locale = useLocale()
  const t = useTranslations('workspace.coverage')
  const row = coverageAt(series, age)
  return (
    <div
      data-testid={baseline ? 'coverage-saved' : 'coverage-current'}
      data-rate={row?.rate}
      className="coverage-reading"
      data-baseline={baseline || undefined}
    >
      <dt>{label}</dt>
      <dd>
        {row ? (
          <>
            <strong>{formatSimulationRate(row.rate, locale)}</strong>
            <span>{t('count', { count: row.covered, paths: series.paths })}</span>
          </>
        ) : (
          <span>{t('outside', { age })}</span>
        )}
      </dd>
    </div>
  )
}

function InspectCoverage({ current, results, close, cashflow, budget }: Inspection) {
  const locale = useLocale()
  const t = useTranslations('workspace.coverage')
  const labels = useTranslations('workspace.review')
  const year = useTranslations('workspace.year')
  const points = useTranslations('simulationCompact.compare.rateChange')
  const money = useMoney()
  const format = useFormatter()
  const dirty = usePlanIsDirty()
  const { result: baseline, retry, pending } = useSavedComparison()
  const saved = useMemo(() => (dirty ? spendingCoverage(baseline) : null), [dirty, baseline])
  const {
    ages,
    params: { endAge, retirementAge, legacyTargetReal },
  } = results
  const [selection, choose] = useState<number | null>(null)
  const reader = useYearCursor(ages, selection, current.median ?? endAge, choose)
  const { age, index } = reader
  const row = current.rows[index]
  const previous = saved && coverageAt(saved, age)
  const shared = saved && sharedAge(current, saved, age)
  const pick = (value: number) => {
    reader.cancel()
    choose(value)
  }
  const jumps = [
    { label: t('retirement'), value: retirementAge, id: 'retire' },
    { label: t('first'), value: current.firstAge, id: 'first' },
    { label: t('end'), value: endAge, id: 'end' },
  ].filter(
    (item, i, all) =>
      item.value !== null &&
      ages.includes(item.value) &&
      (item.id === 'first' ||
        (item.value !== current.firstAge && all.findIndex((j) => j.value === item.value) === i))
  )
  const gap = current.paths - row.covered
  return (
    <>
      <div role="region" aria-label={t('chart')} tabIndex={0} className="coverage-content">
        <div className="coverage-controls">
          <span>{t('through')}</span>
          <YearStepper ages={ages} index={index} onSelect={pick}>
            <span className="ws-year-picker">
              {year('age', { age })}
              <ChevronDown size={14} aria-hidden="true" />
              <select
                aria-label={year('pickYear')}
                value={age}
                data-testid="coverage-age"
                onChange={(event) => pick(Number(event.target.value))}
              >
                {ages.map((choice) => (
                  <option value={choice} key={choice}>
                    {year('age', { age: choice })}
                  </option>
                ))}
              </select>
            </span>
          </YearStepper>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <span className="sr-only">{year('age', { age })}</span>
          <dl className="coverage-values">
            <Reading series={current} age={age} label={dirty ? labels('draft') : t('plan')} />
            {saved && <Reading series={saved} age={age} label={labels('saved')} baseline />}
          </dl>
          {previous && (
            <p className="coverage-delta" data-testid="coverage-delta">
              {row.rate === previous.rate
                ? t('unchanged')
                : t('difference', {
                    change: formatSimulationRateDelta(row.rate - previous.rate, locale, points),
                  })}
            </p>
          )}
        </div>
        {saved &&
          !previous &&
          (shared !== null ? (
            <button
              type="button"
              className="ws-text-link coverage-shared"
              data-testid="coverage-shared"
              onClick={(event) => {
                pick(shared)
                event.currentTarget
                  .closest('.coverage-content')
                  ?.querySelector('select')
                  ?.focus({ preventScroll: true })
              }}
            >
              {t('shared', { age: shared })}
            </button>
          ) : (
            <p>{t('noShared')}</p>
          ))}
        {dirty && !saved && (
          <div className="coverage-retry">
            <p role="status">
              {pending
                ? labels('calculating')
                : retry
                  ? labels('savedInterrupted')
                  : t('noBaseline')}
            </p>
            {retry && (
              <button type="button" className="workspace-button" onClick={retry}>
                {labels('retrySaved')}
              </button>
            )}
          </div>
        )}
        <CoveragePlot current={current} saved={saved} reader={reader} />
        <div className="coverage-jumps">
          {jumps.map(({ label, value, id }) => (
            <button
              type="button"
              key={id}
              onClick={() => pick(value!)}
              aria-pressed={value === age}
              data-testid={`coverage-${id}`}
            >
              {label} <strong>{value}</strong>
            </button>
          ))}
        </div>
        <dl className="coverage-gaps">
          <div>
            <dt>{t('gaps', { age })}</dt>
            <dd data-testid="coverage-cumulative">
              {t('count', { count: gap, paths: current.paths })}
            </dd>
          </div>
          <div>
            <dt>{t('newGaps', { age })}</dt>
            <dd data-testid="coverage-new">{format.number(row.first)}</dd>
          </div>
        </dl>
        <div className="coverage-explanation">
          <p data-testid="coverage-meaning">
            {current.median === null
              ? t('beyond', { age: endAge })
              : t('median', { age: current.median })}
          </p>
          <p>{t('definition')}</p>
          {legacyTargetReal > 0 && (
            <p data-testid="coverage-bequest">
              {t('bequest', { goal: money.full(legacyTargetReal, { cents: 'auto' }) })}
            </p>
          )}
          <button
            type="button"
            className="ws-text-link"
            data-testid="coverage-budget"
            onClick={budget}
          >
            {t('budget')} <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="coverage-footer">
        <button
          type="button"
          className="workspace-button"
          data-testid="coverage-close"
          onClick={close}
        >
          {labels('close')}
        </button>
        <button
          type="button"
          className="workspace-button workspace-button-primary"
          data-testid="coverage-cashflow"
          onClick={() => cashflow(age)}
        >
          {year('cashflow', { age })} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}

export function CoverageDetails({
  trigger,
  close,
}: {
  trigger: HTMLButtonElement | null
  close: () => void
}) {
  const t = useTranslations('workspace.coverage')
  const review = useTranslations('workspace.review')
  const outcome = useTranslations('workspace.outcome')
  const { scrollToSection } = useWorkspace()
  const { setSelection } = useYearSelection()
  const openBudget = useOpenStrategyBudget()
  const follow = useRef<number | 'budget' | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const results = useUsableStoreResults()
  const stale = useSimulationStore(selectResultsStale)
  const problem = useSimulationStore(selectProjectionIssue)
  const run = useSimulationStore((state) => state.runSimulation)
  const series = useMemo(
    () => (stale || problem ? null : spendingCoverage(results)),
    [results, stale, problem]
  )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        data-testid="coverage-details"
        className="coverage-dialog"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          title.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (follow.current === 'budget') {
            openBudget()
            return
          }
          if (follow.current !== null) {
            setSelection(follow.current)
            scrollToSection('cashflow', { focus: true })
            return
          }
          const fallback = document.querySelector<HTMLElement>('[data-testid="plan-menu-trigger"]')
          const back =
            trigger?.getClientRects().length && !trigger.closest('[inert]') ? trigger : fallback
          back?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader>
          <DialogTitle tabIndex={-1} ref={title}>
            {t('title')}
          </DialogTitle>
          <DialogDescription className="sr-only">{t('chart')}</DialogDescription>
        </DialogHeader>
        {results && series ? (
          <InspectCoverage
            results={results}
            current={series}
            close={close}
            budget={() => {
              follow.current = 'budget'
              close()
            }}
            cashflow={(age) => {
              follow.current = age
              close()
            }}
          />
        ) : (
          <>
            <div className="coverage-content">
              <p role="status">
                {problem
                  ? outcome('interrupted')
                  : stale || !results
                    ? review('calculating')
                    : t('missing')}
              </p>
              {problem && (
                <button
                  type="button"
                  className="workspace-button"
                  onClick={() => {
                    title.current?.focus({ preventScroll: true })
                    void run()
                  }}
                >
                  {t('retry')}
                </button>
              )}
            </div>
            <div className="coverage-footer">
              <button
                type="button"
                className="workspace-button"
                data-testid="coverage-close"
                onClick={close}
              >
                {review('close')}
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
