'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Settings2, RotateCcw } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useNearViewport } from '../useNearViewport'
import { Button } from '@/components/ui/button'
import { useMoney } from '@/lib/hooks/useMoney'
import { ageTargets } from '@/lib/validation/ageTargets'
import { revealWorkspaceRegion } from '../workspaceNav'
import { AgeTargetFields } from './AgeTargetFields'
import { usePlanUndo } from '@/components/workspace/PlanUndo'
import {
  comparisonRunCount,
  effectiveRunCount,
  formatSamplingInterval95,
  simulationFingerprint,
} from '@/lib/simulation/context'
import { calculateCombinedExpenses } from '@/lib/simulation/engine'
import { pensionAtStart } from '@/lib/insights/planTiming'
import { hasTimelineErrors } from '@/lib/validation/fieldValidation'
import {
  enabledCashFlows,
  isOnceIncomeFlow,
  isPensionFlow,
  pensionStartAge,
} from '@/lib/simulation/cashFlows'
import {
  useSimulationParams,
  useSimulationStore,
  useUpdateParams,
} from '@/lib/stores/simulationStore'
import type { AgePlannerResponse } from '@/lib/simulation/retirementFrontier.worker'
import {
  compareRetirementAges,
  type RetirementAgeComparison,
} from '@/lib/simulation/retirementFrontier'
import type { CashFlow, SimulationParams } from '@/types'
import { BASE_STORE_KEY, storageKey } from '@/lib/stores/persistenceKey'
import { useWorkspaceUiStore } from '../useWorkspaceUiStore'
import { AgeBudgetChoice } from './AgeBudgetChoice'
import { useAgeTrial } from './useAgeTrial'
import { AgeComparison } from './AgeComparison'
import { RetirementAgeTable } from './RetirementAgeTable'
import './retirement-age.css'

const monthlyAmount = (flow: CashFlow) =>
  flow.frequency === 'annual' ? flow.amount / 12 : flow.frequency === 'once' ? 0 : flow.amount

/** Start at the label, so it stays above the field and below the pinned
 * results even when a failed submission scrolls back up the page. */
function revealTarget(input: HTMLElement, through?: HTMLElement | null) {
  const field = input.closest<HTMLElement>('.ws-age-target')
  if (field)
    revealWorkspaceRegion(
      field,
      through ?? field.querySelector<HTMLElement>('.ws-age-note') ?? field
    )
}

/** The plan's income the comparison counts, summarised for the line above the form. */
function planIncome(params: SimulationParams, horizonEnd: number) {
  // Match the engine's exact horizon [currentAge, horizonEnd]: recurring income
  // during working years adds to portfolio contributions and is also active for
  // earlier candidate retirement ages; flows outside the horizon never book.
  const flows = enabledCashFlows(params.cashFlows).filter((flow) => {
    if (flow.kind === 'expense' || flow.amount <= 0) return false
    if (flow.frequency === 'once') {
      const age = flow.startAge ?? params.currentAge
      return age >= params.currentAge && age <= horizonEnd
    }
    const start = isPensionFlow(flow)
      ? pensionStartAge(flow, params.legalRetirementAge)
      : (flow.startAge ?? params.currentAge)
    const end = flow.endAge ?? horizonEnd
    return start <= horizonEnd && end >= params.currentAge
  })
  const pension = pensionAtStart({
    cashFlows: flows,
    legalRetirementAge: params.legalRetirementAge,
  })
  const oneOffs = flows.filter(isOnceIncomeFlow)
  const recurring = flows.filter((flow) => !isPensionFlow(flow) && !isOnceIncomeFlow(flow))
  return {
    pensionMonthly: pension?.monthly ?? 0,
    pensionFrom: pension?.age ?? null,
    otherMonthly: recurring.reduce((sum, flow) => sum + monthlyAmount(flow), 0),
    oneOffCount: oneOffs.length,
    oneOffTotal: oneOffs.reduce((sum, flow) => sum + flow.amount, 0),
  }
}

function AgeComparisonForm({ scope }: { scope: string }) {
  const params = useSimulationParams()
  const updateParams = useUpdateParams()
  const t = useTranslations('workspace.agePlanner')
  const runWithUndo = usePlanUndo()
  const format = useFormatter()
  const locale = useLocale()
  const {
    settings,
    edit,
    changed,
    resetSettings,
    inspected,
    setInspected,
    run,
    setRun,
    autoStart,
  } = useAgeTrial(scope)
  const { final, includeIncome } = settings
  const [restart, setRestart] = useState(0)
  const answer = useRef<HTMLElement>(null)
  const selection = useRef<HTMLSelectElement>(null)
  const landing = useRef<'answer' | 'fromRules' | 'settings' | null>(null)
  const fieldAnchor = useRef<{ field: HTMLElement; top: number } | null>(null)
  const worker = useRef<Worker | null>(null)
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const runToken = useRef(0)
  const targets = ageTargets(
    settings,
    {
      currentAge: params.currentAge,
      endAge: params.endAge,
      monthlyBudget: calculateCombinedExpenses(params.customExpenses).combinedAnnual / 12,
    },
    locale
  )
  const {
    budget: { value: budget },
    probability: { value: probability },
    end: { value: end },
    maxAge: { value: maxAge },
  } = targets
  const horizonEnd = targets.end.valid ? end : params.endAge
  const income = planIncome(params, horizonEnd)
  const hasIncome = income.pensionMonthly > 0 || income.otherMonthly > 0 || income.oneOffCount > 0
  const historical = params.marketModel === 'historical'
  // The frontier simulates every retirement age. Choosing one of those
  // rows doesn't change its inputs; any other plan edit invalidates it.
  const baseline = useMemo(
    () => simulationFingerprint({ ...params, retirementAge: params.currentAge }),
    [params]
  )
  const inputs = [baseline, budget, probability, end, maxAge, final, includeIncome].join('|')
  const visible = targets.valid && run?.inputs === inputs ? run : null
  const data = visible?.result
  const running = visible?.status === 'running'
  const selected =
    data &&
    (inspected ??
      data.earliestAge ??
      Math.min(params.retirementAge, data.rows[data.rows.length - 1].age))
  const earliest = data?.rows.find((row) => row.age === data.earliestAge)
  // Show the useful part of a long result immediately. Only move the table's
  // own viewport, and never move it again as the reader applies a row.
  const table = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const region = table.current
    const row =
      region?.querySelector<HTMLElement>('[data-earliest]') ??
      region?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!region || !row) return
    const start = row.previousElementSibling?.previousElementSibling ?? row
    const headerHeight = region.querySelector('thead')?.offsetHeight ?? 0
    region.scrollTop = Math.max(0, (start as HTMLElement).offsetTop - headerHeight)
  }, [data])
  const interval =
    data && earliest && !historical
      ? formatSamplingInterval95(
          Math.round((earliest.successRate * data.paths) / 100),
          data.paths,
          format.number
        )
      : null
  const { full: money } = useMoney()
  const percent = (value: number) =>
    format.number(value / 100, { style: 'percent', maximumFractionDigits: 1 })
  const cancelPending = () => {
    runToken.current += 1
    if (fallbackTimer.current !== null) {
      clearTimeout(fallbackTimer.current)
      fallbackTimer.current = null
    }
    if (worker.current) {
      worker.current.terminate()
      worker.current = null
    }
  }

  useEffect(
    () => () => {
      if (worker.current || fallbackTimer.current !== null) {
        cancelPending()
        setRun(null)
      }
    },
    [inputs]
  )

  // One initial comparison on first viewing. Leave edits and the more
  // costly detailed calculation to the explicit submit button. Never
  // start a speculative run on the UI thread.
  const form = useRef<HTMLFormElement>(null)
  const near = useNearViewport(answer, '0px')
  const untouched = useRef(autoStart)
  const initialRequest = useRef(false)
  // Transfers are scoped to this plan and only last while its age tab
  // is open. An unfinished age test needs a decision before replacement.
  const offer = useWorkspaceUiStore((state) => state.ageBudgetRequest)
  const active = useWorkspaceUiStore((state) => state.withdrawalTab === 'age')
  const request = active && offer?.scope === scope ? offer : null
  const protect =
    request &&
    settings.budgetOverride !== null &&
    (!targets.budget.valid || budget !== request.amount)
  function clearOffer() {
    if (offer && useWorkspaceUiStore.getState().ageBudgetRequest === offer)
      useWorkspaceUiStore.setState({ ageBudgetRequest: null })
  }
  function focusAnswer(fromRules: boolean) {
    const lead = answer.current
    if (!lead) return
    lead.focus({ preventScroll: true })
    // Keep the way back in sight after a transfer. In phone landscape
    // reserve the little space between the two bars for the answer.
    const { stickyTop, bottomInset } = useWorkspaceUiStore.getState()
    const tabs =
      fromRules && window.innerHeight - stickyTop - bottomInset >= 320
        ? lead.closest('.ws-withdrawal')?.querySelector<HTMLElement>('.ws-withdrawal-tabs')
        : null
    ;(tabs ?? lead).scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  function takeBudget() {
    if (!request || request !== useWorkspaceUiStore.getState().ageBudgetRequest) return
    clearOffer()
    untouched.current = false
    fieldAnchor.current = null
    const same = targets.budget.valid && budget === request.amount
    if (!same || settings.budgetOverride === null)
      edit({ budgetOverride: { amount: request.amount } })
    if (same && (running || data)) {
      focusAnswer(true)
      return
    }
    landing.current = 'fromRules'
    cancelPending()
    setRestart((version) => version + 1)
  }
  useEffect(() => {
    if (!request) {
      clearOffer()
      return
    }
    untouched.current = false
    if (!protect) takeBudget()
  }, [request, offer])
  useEffect(() => {
    if (!near || !untouched.current || typeof Worker === 'undefined') return
    initialRequest.current = true
    form.current?.requestSubmit()
    initialRequest.current = false
  }, [near])

  function compare(event: FormEvent) {
    event.preventDefault()
    clearOffer()
    fieldAnchor.current = null
    if (!targets.valid) {
      landing.current = null
      const field = form.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')
      if (field && !initialRequest.current) {
        field.focus({ preventScroll: true })
        revealTarget(field)
      }
      return
    }
    cancelPending()
    const token = runToken.current
    const automatic = initialRequest.current
    untouched.current = false
    if (!automatic) landing.current ??= 'answer'
    setInspected(null)
    const state = { inputs }
    const request = {
      monthlyBudget: budget,
      probability,
      endAge: end,
      maxRetirementAge: maxAge,
      final,
      includeIncome: hasIncome ? includeIncome : true,
    }
    setRun({ ...state, status: 'running' })

    const runOnMainThread = () => {
      if (automatic) {
        setRun(null)
        return
      }
      fallbackTimer.current = setTimeout(() => {
        fallbackTimer.current = null
        if (runToken.current !== token) return
        try {
          const data = compareRetirementAges(params, request)
          if (runToken.current !== token) return
          setRun({ ...state, status: 'done', result: data })
        } catch {
          if (runToken.current !== token) return
          setRun({ ...state, status: 'error' })
        }
      }, 0)
    }

    if (typeof Worker === 'undefined') {
      runOnMainThread()
      return
    }

    try {
      const active = new Worker(
        new URL('../../../lib/simulation/retirementFrontier.worker.ts', import.meta.url),
        { type: 'module' }
      )
      worker.current = active
      let receivedMessage = false
      const finish = (message?: RetirementAgeComparison) => {
        if (worker.current !== active || runToken.current !== token) return
        active.terminate()
        worker.current = null
        setRun({ ...state, status: message ? 'done' : 'error', result: message })
      }
      active.onmessage = ({ data: reply }: MessageEvent<AgePlannerResponse>) => {
        if (worker.current !== active || runToken.current !== token) return
        receivedMessage = true
        if (reply.type === 'progress') setRun({ ...state, status: 'running', progress: reply })
        else finish(reply.type === 'result' ? reply.data : undefined)
      }
      active.onerror = active.onmessageerror = () => {
        if (worker.current !== active || runToken.current !== token) return
        active.terminate()
        worker.current = null
        if (!receivedMessage) {
          runOnMainThread()
          return
        }
        setRun({ ...state, status: 'error' })
      }
      active.postMessage({ params, targets: request })
    } catch {
      worker.current?.terminate()
      worker.current = null
      runOnMainThread()
    }
  }

  // Hold the field steady as the result above it disappears or returns
  // (e.g. deleting and retyping the last digit of the monthly budget).
  function rememberField(field: EventTarget) {
    if (field instanceof HTMLElement)
      fieldAnchor.current = { field, top: field.getBoundingClientRect().top }
  }
  useLayoutEffect(() => {
    const anchor = fieldAnchor.current
    fieldAnchor.current = null
    if (anchor?.field.isConnected) {
      window.scrollBy({
        top: anchor.field.getBoundingClientRect().top - anchor.top,
        behavior: 'instant',
      })
      if (document.activeElement === anchor.field) revealTarget(anchor.field)
    }
  })
  useLayoutEffect(() => {
    if (!active) {
      landing.current = null
      return
    }
    // Position the field after React has removed the prompt above it.
    if (offer || !landing.current) return
    if (landing.current === 'settings') showSettings()
    else if (running) focusAnswer(landing.current === 'fromRules')
    else return
    landing.current = null
  }, [active, offer, running])
  useEffect(() => {
    // Submit after the inputs show the plan values, including the default
    // maximum age for its current horizon.
    if (restart > 0) form.current?.requestSubmit()
  }, [restart])
  function reset() {
    clearOffer()
    fieldAnchor.current = null
    cancelPending()
    resetSettings()
    setRestart((version) => version + 1)
  }
  function beginEdit(field: HTMLElement) {
    clearOffer()
    untouched.current = false
    rememberField(field)
  }
  function showSettings() {
    const field = form.current?.querySelector('input')
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'center', behavior: 'instant' })
    field?.select()
    if (field) revealTarget(field, form.current?.querySelector<HTMLElement>('.ws-age-compute'))
  }
  function showTable(age: number) {
    const region = table.current
    const row = region?.querySelector<HTMLElement>(`[data-age="${age}"]`)
    if (!region || !row) return
    const target = row.querySelector<HTMLButtonElement>('.ws-age-inspect') ?? region
    target.focus({ preventScroll: true })
    // On a previously scrolled table, WebKit can spend the scroll margin
    // inside the table and leave its header under the dock. Position the
    // page and the inner row independently using the live dock offset.
    const inset = Number.parseFloat(window.getComputedStyle(region).scrollMarginTop) || 0
    window.scrollBy({ top: region.getBoundingClientRect().top - inset, behavior: 'instant' })
    region.scrollTop = Math.max(
      0,
      row.offsetTop - (region.querySelector('thead')?.offsetHeight ?? 0) - row.offsetHeight
    )
  }
  const applicable = (age: number) => !hasTimelineErrors({ ...params, retirementAge: age })
  const applyAge = (age: number) => {
    if (age === params.retirementAge || !applicable(age)) return
    runWithUndo(
      {
        testId: 'age-applied-toast',
        undoTestId: 'age-applied-undo',
        message: t('appliedToast', { age }),
      },
      () => updateParams({ retirementAge: age })
    )
  }
  const headline =
    data &&
    (data.rows.length === 1
      ? t(data.earliestAge === null ? 'explore.singleMiss' : 'explore.singleHit', {
          age: data.rows[0].age,
        })
      : data.earliestAge === null
        ? t('none', { from: data.rows[0].age, to: data.rows[data.rows.length - 1].age })
        : t('earliest', { age: data.earliestAge }))
  return (
    <section
      className="ws-age-planner"
      aria-labelledby="ws-age-title"
      data-testid="retirement-age-planner"
    >
      {protect && request && (
        <AgeBudgetChoice
          amount={request.amount}
          previous={targets.budget.valid ? budget : null}
          keep={() => {
            landing.current = 'settings'
            clearOffer()
          }}
          replace={takeBudget}
        />
      )}
      <header
        ref={answer}
        className="ws-age-lead"
        tabIndex={-1}
        data-ready={Boolean(data) || undefined}
      >
        <h3 id="ws-age-title" className={data ? 'sr-only' : 'ws-withdrawal-h3'}>
          {t('title')}
        </h3>
        <div className="ws-age-status-row">
          <div className="ws-age-answer">
            <p role="status" aria-live="polite" className="ws-age-status">
              {!targets.valid
                ? t('input.blocked')
                : running
                  ? visible.progress
                    ? t('progress', visible.progress)
                    : t('running')
                  : visible?.status === 'error'
                    ? t('error')
                    : (headline ?? (run ? t('explore.outdated') : null))}
              {earliest && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">. {t('explore.success')} </span>
                  <strong data-testid="age-result-rate">
                    {formatSimulationRate(earliest.successRate, locale, probability)}
                  </strong>
                </>
              )}
            </p>
            {running && (
              <progress
                className="ws-age-progress"
                aria-label={t('running')}
                value={visible.progress?.done}
                max={visible.progress?.total ?? 1}
              />
            )}
            {data && (
              <p className="ws-age-result">
                {t('explore.caption', {
                  budget: targets.budget.rounded
                    ? t('input.monthlyEstimate', {
                        monthly: money(targets.budget.displayed, { cents: 'auto' }),
                        annual: money(targets.budget.yearly, { cents: 'auto' }),
                      })
                    : money(targets.budget.displayed, { cents: 'auto' }),
                  goal: percent(probability),
                  end,
                })}
                {hasIncome && !includeIncome && <> · {t('explore.withoutIncome')}</>}
              </p>
            )}
          </div>
          {data && (
            <button
              className="ws-text-link"
              type="button"
              onClick={showSettings}
              data-testid="age-goals"
            >
              <Settings2 size={16} aria-hidden="true" />
              {t('explore.settings')}
            </button>
          )}
        </div>
      </header>
      {data && selected !== undefined && (
        <AgeComparison
          data={data}
          goal={probability}
          selected={selected}
          currentAge={params.currentAge}
          planned={params.retirementAge}
          onSelect={setInspected}
          selectionRef={selection}
          onShowTable={showTable}
          onApply={applyAge}
          unavailable={
            applicable(selected)
              ? undefined
              : t('comparisonOnly', { current: params.currentAge, end: params.endAge })
          }
        />
      )}
      <form
        ref={form}
        className="ws-age-form"
        onSubmit={compare}
        noValidate
        onInputCapture={(event) => {
          if (event.target instanceof HTMLElement) beginEdit(event.target)
        }}
      >
        <p className="ws-withdrawal-muted">{t('intro')}</p>
        {hasIncome && (
          <div className="ws-age-income" data-testid="age-planner-income">
            <button
              type="button"
              role="switch"
              aria-checked={includeIncome}
              className="ws-switch"
              data-testid="age-planner-include-income"
              onClick={(event) => {
                beginEdit(event.currentTarget)
                edit({ includeIncome: !includeIncome })
              }}
            >
              <span aria-hidden="true" className="ws-switch-track" />
              {t('includeIncome')}
            </button>
            <p className="ws-withdrawal-muted" data-off={!includeIncome || undefined}>
              {includeIncome
                ? [
                    income.pensionMonthly > 0 &&
                      t('incomePension', {
                        amount: money(income.pensionMonthly),
                        age: income.pensionFrom ?? '',
                      }),
                    income.otherMonthly > 0 &&
                      t('incomeOther', { amount: money(income.otherMonthly) }),
                    income.oneOffCount > 0 &&
                      t('incomeOneOff', {
                        count: income.oneOffCount,
                        amount: money(income.oneOffTotal),
                      }),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : t('incomeOff')}
            </p>
          </div>
        )}
        <AgeTargetFields
          targets={targets}
          settings={settings}
          edit={edit}
          beforeEdit={beginEdit}
          paths={historical ? effectiveRunCount(params) : comparisonRunCount([params], final)}
          historical={historical}
        />
        <div className="ws-age-compute">
          {!historical && (
            <label>
              {t('precision')}
              <select
                value={final ? 'final' : 'quick'}
                onChange={(e) => edit({ final: e.target.value === 'final' })}
              >
                <option value="quick">
                  {t('quick', { paths: comparisonRunCount([params], false) })}
                </option>
                <option value="final">
                  {t('final', { paths: comparisonRunCount([params], true) })}
                </option>
              </select>
            </label>
          )}
          {changed && !running && (
            <button type="button" className="ws-text-link" data-testid="age-reset" onClick={reset}>
              <RotateCcw aria-hidden="true" size={16} />
              {t('explore.reset')}
            </button>
          )}
          {running ? (
            <Button
              type="button"
              variant="outline"
              onClick={(event) => {
                event.preventDefault()
                cancelPending()
                setRun(null)
              }}
            >
              {t('cancel')}
            </Button>
          ) : (
            <Button type="submit">{t('compare')}</Button>
          )}
        </div>
      </form>
      {data && (
        <>
          <RetirementAgeTable
            data={data}
            params={params}
            goal={probability}
            selected={selected}
            tableRef={table}
            inspectAge={(age) => {
              setInspected(age)
              selection.current?.focus({ preventScroll: true })
              answer.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
            }}
            applicable={applicable}
            applyAge={(age) => {
              setInspected(age)
              applyAge(age)
            }}
          />
          <p className="ws-withdrawal-muted">
            {t(historical ? 'historicalSample' : final ? 'finalSample' : 'quickSample', {
              paths: data.paths,
            })}{' '}
            {t('sample', {
              end,
              probability: percent(probability),
            })}
            {interval && (
              <>
                {' '}
                {t('interval', {
                  age: earliest!.age,
                  low: interval.lower,
                  high: interval.upper,
                })}
              </>
            )}
          </p>
        </>
      )}
      <details className="ws-age-method">
        <summary>{t('method')}</summary>
        <p>{t('budgetMethod')}</p>
        <p>{t('successMethod')}</p>
      </details>
    </section>
  )
}

export function RetirementAgePlanner() {
  const activePlanId = useSimulationStore((state) => state.activePlanId)
  const scope = `${storageKey(BASE_STORE_KEY)}:${activePlanId}`
  return <AgeComparisonForm key={scope} scope={scope} />
}
