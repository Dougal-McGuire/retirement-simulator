'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useNearViewport } from '../useNearViewport'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { showActionToast } from '@/components/ui/action-toast'
import {
  comparisonRunCount,
  formatSamplingInterval95,
  simulationFingerprint,
} from '@/lib/simulation/context'
import { calculateCombinedExpenses } from '@/lib/simulation/engine'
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
  const pensions = flows.filter(isPensionFlow)
  const oneOffs = flows.filter(isOnceIncomeFlow)
  const recurring = flows.filter((flow) => !isPensionFlow(flow) && !isOnceIncomeFlow(flow))
  return {
    pensionMonthly: pensions.reduce((sum, flow) => sum + monthlyAmount(flow), 0),
    pensionFrom: pensions.length
      ? Math.min(...pensions.map((flow) => pensionStartAge(flow, params.legalRetirementAge)))
      : null,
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
  const tp = useTranslations('plans')
  const format = useFormatter()
  const locale = useLocale()
  const [budgetOverride, setBudget] = useState<string | null>(null)
  const [probability, setProbability] = useState('90')
  const [endOverride, setEnd] = useState<string | null>(null)
  const [maxOverride, setMaxAge] = useState<string | null>(null)
  const [final, setFinal] = useState(false)
  const [includeIncome, setIncludeIncome] = useState(true)
  const [run, setRun] = useState<Run | null>(null)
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
  const money = (value: number, signed = false) =>
    format.number(value, {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 0,
      signDisplay: signed ? 'exceptZero' : 'auto',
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
  const near = useNearViewport(form, '0px')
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
    cancelPending()
    const token = runToken.current
    const automatic = initialRequest.current
    untouched.current = false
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
  const applicable = (age: number) => !hasTimelineErrors({ ...params, retirementAge: age })
  const applyAge = (age: number) => {
    const {
      activePlanId,
      params: { retirementAge: previousAge },
    } = useSimulationStore.getState()
    if (age === previousAge || !applicable(age)) return
    updateParams({ retirementAge: age })
    showActionToast({
      testId: 'age-applied-toast',
      message: t('appliedToast', { age }),
      undo: {
        label: tp('actions.undo'),
        testId: 'age-applied-undo',
        run: () => {
          const state = useSimulationStore.getState()
          if (state.activePlanId === activePlanId && state.params.retirementAge === age) {
            state.updateParams({ retirementAge: previousAge })
          }
        },
      },
    })
  }
  const headline =
    data &&
    (data.earliestAge === null
      ? t('none', { from: data.rows[0].age, to: data.rows[data.rows.length - 1].age })
      : t('earliest', { age: data.earliestAge }))
  return (
    <section
      className="ws-age-planner"
      aria-labelledby="ws-age-title"
      data-testid="retirement-age-planner"
    >
      <header>
        <h3 id="ws-age-title" className="ws-withdrawal-h3">
          {t('title')}
        </h3>
        <p className="ws-withdrawal-muted">{t('intro')}</p>
      </header>
      {hasIncome && (
        <div className="ws-age-income" data-testid="age-planner-income">
          <button
            type="button"
            role="switch"
            aria-checked={includeIncome}
            className="ws-switch"
            data-testid="age-planner-include-income"
            onClick={() => {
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
      <form
        ref={form}
        className="ws-age-form"
        onSubmit={compare}
        onInput={() => {
          untouched.current = false
        }}
      >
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
      <div className="ws-age-status-row" data-ready={Boolean(data) || undefined}>
        <div className="ws-age-answer">
          <p role="status" aria-live="polite" className="ws-age-status">
            {running
              ? visible.progress
                ? t('progress', visible.progress)
                : t('running')
              : visible?.status === 'error'
                ? t('error')
                : headline}
          </p>
          {running && (
            <progress
              className="ws-age-progress"
              aria-label={t('running')}
              value={visible.progress?.done}
              max={visible.progress?.total ?? 1}
            />
          )}
          {earliest && (
            <p className="ws-age-result">
              <strong data-testid="age-result-rate">
                {formatSimulationRate(earliest.successRate, locale, Number(probability))}
              </strong>{' '}
              {t('atBudget', { budget: money(Number(budget)) })}
            </p>
          )}
        </div>
        {earliest &&
          (applicable(earliest.age) ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="age-planner-apply-earliest"
              aria-disabled={earliest.age === params.retirementAge}
              onClick={() => applyAge(earliest.age)}
            >
              {t(earliest.age === params.retirementAge ? 'chosen' : 'applyEarliest', {
                age: earliest.age,
              })}
            </Button>
          ) : (
            <p className="ws-withdrawal-muted">
              {t('comparisonOnly', { current: params.currentAge, end: params.endAge })}
            </p>
          ))}
      </div>
      {data && (
        <>
          <div
            className="ws-age-table"
            ref={table}
            tabIndex={0}
            role="region"
            aria-label={t('table')}
          >
            <table>
              <caption className="sr-only">{t('table')}</caption>
              <thead>
                <tr>
                  {(['age', 'rate', 'limit'] as const).map((field) => (
                    <th scope="col" key={field} aria-label={t(field)}>
                      <span className="ws-age-wide">{t(field)}</span>
                      <span className="ws-age-compact">{t(`short.${field}`)}</span>
                    </th>
                  ))}
                  <th scope="col" className="ws-age-gain">
                    {t('gain')}
                  </th>
                  <th scope="col" className="ws-age-action-cell">
                    <span className="sr-only">{t('action')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr
                    key={row.age}
                    data-testid={row.age === params.retirementAge ? 'age-current' : undefined}
                    aria-current={row.age === params.retirementAge || undefined}
                    data-earliest={row.age === data.earliestAge || undefined}
                  >
                    <th scope="row">{row.age}</th>
                    <td
                      title={t('count', {
                        hits: Math.round((row.successRate * data.paths) / 100),
                        paths: data.paths,
                      })}
                    >
                      {formatSimulationRate(row.successRate, locale, Number(probability))}
                    </td>
                    <td>
                      {row.monthlyLimit === null ? t('unfunded') : money(row.monthlyLimit)}
                      {row.extraYearGain !== null && (
                        <span className="ws-age-gain-inline">
                          {t('gainCompact', { amount: money(row.extraYearGain, true) })}
                        </span>
                      )}
                    </td>
                    <td className="ws-age-gain">
                      {row.extraYearGain === null ? '—' : money(row.extraYearGain, true)}
                    </td>
                    <td className="ws-age-action-cell">
                      {applicable(row.age) ? (
                        <button
                          type="button"
                          className="ws-link-button ws-age-apply"
                          data-testid={`age-planner-apply-${row.age}`}
                          aria-disabled={row.age === params.retirementAge}
                          aria-label={t(row.age === params.retirementAge ? 'chosen' : 'applyAria', {
                            age: row.age,
                          })}
                          onClick={() => applyAge(row.age)}
                        >
                          {t(row.age === params.retirementAge ? 'current' : 'apply')}
                        </button>
                      ) : (
                        <span
                          title={t('comparisonOnly', {
                            current: params.currentAge,
                            end: params.endAge,
                          })}
                        >
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
