'use client'

import { useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react'
import type { SimulationParams } from '@/types'
import {
  DEFAULT_SPENDING_CUT,
  buildScenarioParams,
  buildScenarioSelection,
  type ScenarioId,
} from '@/lib/simulation/planInsights'
import {
  useRunSimulation,
  useSimulationParams,
  useSimulationStore,
} from '@/lib/stores/simulationStore'
import { useScenarioPlan } from '@/components/plans/useScenarioPlan'
import { ScenarioPlanDialog } from '@/components/plans/ScenarioPlanDialog'
import { Button } from '@/components/ui/button'
import { useRateFormat } from '../ResultFigures'
import { usePlanUndo } from '../PlanUndo'
import { useUsableStoreResults } from '../useUsableResults'
import { selectResultsStale } from '../useRunStatus'
import { useReviewProjection } from '../useReviewProjection'
import { CombinedOutcome } from './CombinedOutcome'
import { ExpenseChanges } from './ExpenseChanges'
import { expenseChanges } from '@/lib/insights/expenseChanges'
import { retirementSliderRange } from '@/lib/validation/fieldValidation'
import { CombinedChoice, type TrialOption } from './CombinedChoice'
import { useMoney } from '@/lib/hooks/useMoney'
import { TrialReduction } from './TrialReduction'
import { TrialSavings } from './TrialSavings'
import { TrialAge } from './TrialAge'
import { useLeverPreview } from './useLeverPreview'
import './combined-impact.css'

/** One joint simulation at the active plan's run count. No committed edits
 * until Apply. The Save dialog receives a snapshot of the measured selection. */
export function CombinedImpact({
  source,
  close,
}: {
  source: HTMLButtonElement
  close: () => void
}) {
  const t = useTranslations('workspace.levers.combine')
  const rate = useRateFormat()
  const viewport = useRef<HTMLDivElement>(null)
  const [inspecting, setInspecting] = useState(false)
  const base = useSimulationParams()
  const runWithUndo = usePlanUndo()
  const { nameOf, previewOf } = useLeverPreview()
  const { activePlan, sourceName, atPlanLimit, limitMessage, saveScenario } = useScenarioPlan()
  const [saved, setSaved] = useState<SimulationParams>()
  const returnTo = useRef<HTMLElement | null>(null)
  const [excluded, setExcluded] = useState<ScenarioId[]>([])
  const te = useTranslations('workspace.levers.expenses')
  const [kept, setKept] = useState<string[]>([])
  const [retirementAge, setRetirementAge] = useState<number>()
  const range = retirementSliderRange(base).entryBounds
  const canAdjustAge = range.min < range.max
  const money = useMoney()
  const tl = useTranslations('workspace.levers')
  const [annualSavings, setAnnualSavings] = useState<number>()
  const [cut, setCut] = useState(DEFAULT_SPENDING_CUT)
  const limits = useMemo(
    () => ({ keepExpenses: kept, retirementAge, annualSavings, spendingCut: cut }),
    [kept, retirementAge, annualSavings, cut]
  )
  const presetSavings = useMemo(
    () => buildScenarioParams(base).find(({ id }) => id === 'moreSavings')!.params.annualSavings,
    [base]
  )
  const spending = useMemo(
    () =>
      buildScenarioParams(base, { spendingCut: cut }).find(({ id }) => id === 'lowerSpending')!
        .params,
    [base, cut]
  )
  const bills = useMemo(() => expenseChanges(base, spending), [base, spending])
  const changed = bills.filter(({ flow }) => !kept.includes(flow.id)).length
  const partial = changed < bills.length
  const none = partial && changed === 0
  const options = useMemo<TrialOption[]>(
    () =>
      buildScenarioParams(base, limits).map(({ id, params }) => {
        if (id === 'laterRetirement' && canAdjustAge) {
          const age = params.retirementAge
          const diff = age - base.retirementAge
          return {
            id,
            age,
            name:
              diff === 0 ? t('same') : t(diff < 0 ? 'earlier' : 'later', { years: Math.abs(diff) }),
            ...previewOf(id, base, params),
            enabled: diff !== 0,
          }
        }
        if (id === 'moreSavings') {
          const value = params.annualSavings
          if (annualSavings !== undefined && value !== presetSavings) {
            return {
              id,
              savings: value,
              name: t(value === base.annualSavings ? 'savings.same' : 'savings.different'),
              text: tl('annualPreview', {
                before: money.full(base.annualSavings),
                after: money.full(value),
              }),
              enabled: value !== base.annualSavings,
            }
          }
          return { id, savings: value, name: nameOf(id), ...previewOf(id, base, params) }
        }
        if (id === 'lowerSpending' && partial)
          return {
            id,
            name: te('partial', { percent: cut }),
            text: none ? te('empty') : previewOf(id, base, params).text,
            enabled: true,
          }
        if (id === 'lowerSpending') {
          return { id, name: te('full', { percent: cut }), ...previewOf(id, base, params) }
        }
        return {
          id,
          name: nameOf(id, base.retirementAge, params.retirementAge),
          ...previewOf(id, base, params),
        }
      }),
    [
      base,
      limits,
      nameOf,
      previewOf,
      te,
      none,
      partial,
      t,
      canAdjustAge,
      annualSavings,
      presetSavings,
      money,
      tl,
      cut,
    ]
  )
  const selected = useMemo(
    () =>
      options
        .filter(
          ({ id, enabled }) =>
            enabled && !excluded.includes(id) && !(id === 'lowerSpending' && none)
        )
        .map(({ id }) => id),
    [options, excluded, none]
  )
  const patch = useMemo(
    () => buildScenarioSelection(base, selected, limits),
    [base, selected, limits]
  )
  const proposal = useMemo(
    () => (selected.length ? { ...base, ...patch } : null),
    [base, patch, selected]
  )
  const results = useUsableStoreResults()
  const stale = useSimulationStore(selectResultsStale)
  const current = stale ? null : results
  const running = useSimulationStore(
    (state) => state.isLoading || (state.pendingRun && !state.autoRunSuspended)
  )
  const run = useRunSimulation()
  const preview = useReviewProjection(current ? proposal : null)
  const ready = !!proposal && !!current && !!preview.result
  const retry = current ? preview.retry : proposal && !running ? () => void run() : undefined

  // On a short display the full result can sit entirely below the choices.
  // Move both the scroll position and keyboard focus within this dialog.
  function jump() {
    const area = viewport.current
    if (!area) return
    if (inspecting) {
      area.scrollTop = 0
      const first = area.querySelector<HTMLInputElement>('input:enabled')
      const target = first ?? area
      target.focus({ preventScroll: true })
      first?.scrollIntoView({ block: 'nearest' })
    } else {
      const answer = area.querySelector<HTMLElement>('#combination-result')
      answer?.focus({ preventScroll: true })
      answer?.scrollIntoView({ block: 'start' })
    }
    setInspecting(!inspecting)
  }

  function apply() {
    const state = useSimulationStore.getState()
    if (!ready || state.activePlanId !== activePlan?.id || state.params !== base) return
    runWithUndo(
      {
        testId: 'combined-applied-toast',
        message: t('applied', { count: selected.length }),
      },
      () => state.updateParams(patch)
    )
    close()
  }
  function save(name: string): string | undefined {
    if (!saved) return undefined
    const issue = saveScenario(name, saved, source)
    if (issue) return issue
    returnTo.current = source
    close()
    return undefined
  }
  const suggestion = selected
    .map((id) => {
      if (id === 'laterRetirement')
        return t('name.laterRetirement', { age: proposal?.retirementAge ?? base.retirementAge })
      if (id === 'moreSavings' && annualSavings !== undefined && annualSavings !== presetSavings)
        return t('savings.name', { amount: money.full(annualSavings) })
      if (id === 'lowerSpending')
        return partial
          ? te('selectedName', { count: changed, percent: cut })
          : te('short', { percent: cut })
      return t(`name.${id}`)
    })
    .join(' · ')
  return (
    <>
      <button
        type="button"
        className="ws-combine-jump"
        data-testid="combine-jump"
        aria-controls="combine-scroll"
        onClick={jump}
      >
        <span>{t(inspecting ? 'toChoices' : 'toOutcome')}</span>
        <span className="ws-combine-rates">
          <span className="sr-only">
            {t('success')} {t('draft')}
          </span>
          {current ? rate(current.successRate) : '—'}
          <ArrowRight size={14} aria-hidden="true" />
          <span className="sr-only">{t('proposed')}</span>
          <strong>
            {preview.result ? rate(preview.result.successRate) : preview.pending ? '…' : '—'}
          </strong>
        </span>
        {inspecting ? (
          <ChevronUp aria-hidden="true" size={16} />
        ) : (
          <ChevronDown aria-hidden="true" size={16} />
        )}
      </button>
      <div
        ref={viewport}
        id="combine-scroll"
        role="region"
        aria-label={t('title')}
        tabIndex={0}
        className="ws-combine-scroller"
        onScroll={(event) => {
          const area = event.currentTarget
          const { scrollHeight, scrollTop, clientHeight } = area
          if (scrollHeight <= clientHeight + 1) return
          // A long list of bills can fill several screens before the result.
          // Keep the forward link until the result fits or reaches the top.
          const outcome = area.querySelector('.ws-combine-outcome')?.getBoundingClientRect()
          const view = area.getBoundingClientRect()
          setInspecting(
            scrollTop > 0 &&
              (scrollTop + clientHeight >= scrollHeight - 1 ||
                (!!outcome && (outcome.bottom <= view.bottom + 1 || outcome.top <= view.top + 8)))
          )
        }}
      >
        <fieldset>
          <legend className="sr-only">{t('choices')}</legend>
          {options.map((option) => {
            const { id, age } = option
            return (
              <CombinedChoice
                key={id}
                {...option}
                checked={selected.includes(id)}
                onChange={(include) => {
                  if (id === 'lowerSpending' && include && none) setKept([])
                  setExcluded((list) =>
                    include ? list.filter((other) => other !== id) : [...list, id]
                  )
                }}
              >
                {id === 'lowerSpending' ? (
                  <TrialReduction
                    percent={cut}
                    text={option.text}
                    onChange={(value) => {
                      setCut(value)
                      setExcluded((list) => list.filter((other) => other !== id))
                    }}
                  />
                ) : id === 'moreSavings' && option.savings !== undefined ? (
                  <TrialSavings
                    base={base.annualSavings}
                    preset={presetSavings}
                    text={option.text}
                    amount={option.savings}
                    onChange={(value) => {
                      setAnnualSavings(value)
                      setExcluded((list) => list.filter((other) => other !== id))
                    }}
                  />
                ) : (
                  id === 'laterRetirement' &&
                  age !== undefined && (
                    <TrialAge
                      base={base}
                      age={age}
                      onChange={(value) => {
                        setRetirementAge(value)
                        setExcluded((list) => list.filter((other) => other !== id))
                      }}
                    />
                  )
                )}
              </CombinedChoice>
            )
          })}
        </fieldset>
        {bills.length > 0 && !excluded.includes('lowerSpending') && (
          <ExpenseChanges
            base={base}
            proposal={spending}
            selection={{ kept, onKeep: setKept, percent: cut }}
          />
        )}
        <CombinedOutcome
          age={base.endAge}
          current={current}
          projected={preview.result}
          available={options.some((option) => option.enabled)}
          empty={!proposal}
          pending={!!proposal && (current ? preview.pending : running)}
          retry={retry}
        />
        {atPlanLimit && (
          <p className="ws-combine-limit" id="combine-limit">
            {limitMessage}
          </p>
        )}
      </div>
      <div className="ws-combine-actions">
        <Button
          type="button"
          variant="outline"
          data-testid="combine-save"
          aria-describedby={atPlanLimit ? 'combine-limit' : undefined}
          disabled={!ready || atPlanLimit}
          onClick={(event) => {
            if (!proposal || !ready || atPlanLimit) return
            returnTo.current = event.currentTarget
            setSaved(proposal)
          }}
        >
          {t('save')}
        </Button>
        <Button type="button" data-testid="combine-apply" disabled={!ready} onClick={apply}>
          {t('apply')}
        </Button>
      </div>
      <ScenarioPlanDialog
        open={!!saved}
        onOpenChange={(show) => {
          if (!show) setSaved(undefined)
        }}
        sourceName={sourceName}
        suggestedName={suggestion}
        saved={activePlan?.params ?? base}
        proposal={saved}
        returnFocusRef={returnTo}
        onConfirm={save}
        blockedReason={atPlanLimit ? limitMessage : undefined}
      />
    </>
  )
}
