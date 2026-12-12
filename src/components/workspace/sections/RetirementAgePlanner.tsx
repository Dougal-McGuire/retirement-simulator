'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Settings2, RotateCcw } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useNearViewport } from '../useNearViewport'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { usePlanUndo } from '@/components/workspace/PlanUndo'
import {
  comparisonRunCount,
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
import { AgeComparison } from './AgeComparison'
import { RetirementAgeTable } from './RetirementAgeTable'
import './retirement-age.css'

const monthlyAmount = (flow: CashFlow) =>
  flow.frequency === 'annual' ? flow.amount / 12 : flow.frequency === 'once' ? 0 : flow.amount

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

interface Run {
  inputs: string
  status: 'running' | 'error' | 'done'
  progress?: { done: number; total: number }
  result?: RetirementAgeComparison
}

function AgeComparisonForm() {
  const params = useSimulationParams()
  const updateParams = useUpdateParams()
  const t = useTranslations('workspace.agePlanner')
  const runWithUndo = usePlanUndo()
  const format = useFormatter()
  const locale = useLocale()
  const [budgetOverride, setBudget] = useState<string | null>(null)
  const [probability, setProbability] = useState('90')
  const [endOverride, setEnd] = useState<string | null>(null)
  const [maxOverride, setMaxAge] = useState<string | null>(null)
  const [final, setFinal] = useState(false)
  const [includeIncome, setIncludeIncome] = useState(true)
  const [run, setRun] = useState<Run | null>(null)
  const [inspected, setInspected] = useState<number | null>(null)
  const [restart, setRestart] = useState(0)
  const answer = useRef<HTMLElement>(null)
  const selection = useRef<HTMLSelectElement>(null)
  const revealAnswer = useRef(false)
  const fieldAnchor = useRef<{ field: HTMLElement; top: number } | null>(null)
  const changed =
    budgetOverride !== null ||
    probability !== '90' ||
    endOverride !== null ||
    maxOverride !== null ||
    final ||
    !includeIncome
  const worker = useRef<Worker | null>(null)
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const runToken = useRef(0)
  const budget =
    budgetOverride ??
    String(Math.round(calculateCombinedExpenses(params.customExpenses).combinedMonthly))
  const end = endOverride ?? String(params.endAge)
  const horizonEnd =
    Number.isFinite(Number(end)) && Number(end) >= params.currentAge ? Number(end) : params.endAge
  const income = planIncome(params, horizonEnd)
  const hasIncome = income.pensionMonthly > 0 || income.otherMonthly > 0 || income.oneOffCount > 0
  const maximumAge = Math.min(100, Number(end))
  const maxAge = maxOverride ?? String(maximumAge)
  const historical = params.marketModel === 'historical'
  // The frontier simulates every retirement age. Choosing one of those
  // rows doesn't change its inputs; any other plan edit invalidates it.
  const baseline = useMemo(
    () => simulationFingerprint({ ...params, retirementAge: params.currentAge }),
    [params]
  )
  const inputs = [baseline, budget, probability, end, maxAge, final, includeIncome].join('|')
  const visible = run?.inputs === inputs ? run : null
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
  const money = (value: number) =>
    format.number(value, {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 0,
    })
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
  const untouched = useRef(true)
  const initialRequest = useRef(false)
  useEffect(() => {
    if (!near || !untouched.current || typeof Worker === 'undefined') return
    initialRequest.current = true
    form.current?.requestSubmit()
    initialRequest.current = false
  }, [near])

  function compare(event: FormEvent) {
    event.preventDefault()
    fieldAnchor.current = null
    cancelPending()
    const token = runToken.current
    const automatic = initialRequest.current
    untouched.current = false
    revealAnswer.current = !automatic
    setInspected(null)
    const state = { inputs }
    const targets = {
      monthlyBudget: Number(budget),
      probability: Number(probability),
      endAge: Number(end),
      maxRetirementAge: Number(maxAge),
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
          const data = compareRetirementAges(params, targets)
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
      active.postMessage({ params, targets })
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
    }
  }, [inputs, data])
  useLayoutEffect(() => {
    if (!running || !revealAnswer.current) return
    revealAnswer.current = false
    answer.current?.focus({ preventScroll: true })
    answer.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [running])
  useEffect(() => {
    // Submit after the inputs show the plan values, including the default
    // maximum age for its current horizon.
    if (restart > 0) form.current?.requestSubmit()
  }, [restart])
  function reset() {
    fieldAnchor.current = null
    cancelPending()
    setBudget(null)
    setProbability('90')
    setMaxAge(null)
    setEnd(null)
    setIncludeIncome(true)
    setFinal(false)
    setRestart((version) => version + 1)
  }
  function showSettings() {
    const field = form.current?.querySelector('input')
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'center', behavior: 'instant' })
    field?.select()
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
              {running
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
                    {formatSimulationRate(earliest.successRate, locale, Number(probability))}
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
                  budget: money(Number(budget)),
                  goal: percent(Number(probability)),
                  end: Number(end),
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
          goal={Number(probability)}
          selected={selected}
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
        onInputCapture={(event) => rememberField(event.target)}
        onInput={() => {
          untouched.current = false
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
                rememberField(event.currentTarget)
                untouched.current = false
                setIncludeIncome((on) => !on)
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
        <div className="ws-age-targets">
          <label>
            {t('budget')}
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              required
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </label>
          <label>
            {t('probability')}
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              required
              value={probability}
              onChange={(e) => setProbability(e.target.value)}
            />
          </label>
          <label>
            {t('end')}
            <Input
              type="number"
              inputMode="numeric"
              min={params.currentAge}
              max={120}
              step={1}
              required
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label>
            {t('maxAge')}
            <Input
              type="number"
              inputMode="numeric"
              min={params.currentAge}
              max={maximumAge}
              step={1}
              required
              value={maxAge}
              onChange={(e) => setMaxAge(e.target.value)}
            />
          </label>
        </div>
        <div className="ws-age-compute">
          {!historical && (
            <label>
              {t('precision')}
              <select
                value={final ? 'final' : 'quick'}
                onChange={(e) => setFinal(e.target.value === 'final')}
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
            goal={Number(probability)}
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
              end: Number(end),
              probability: percent(Number(probability)),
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
  return <AgeComparisonForm key={activePlanId} />
}
