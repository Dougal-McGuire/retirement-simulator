'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  ArrowRight,
  ChartNoAxesColumn,
  ChevronDown,
  Pencil,
  StepBack,
  StepForward,
} from 'lucide-react'
import { FanAgePicker } from '@/components/simulation-compact/FanTimeline'
import { YearColumns } from '@/components/workspace/YearStepper'
import { useYearCursor, type YearCursor } from '@/components/workspace/useYearCursor'
import { useMoney } from '@/lib/hooks/useMoney'
import type { CashFlow } from '@/types'
import { budgetEntryStatus, type BudgetTimeline } from './budgetTimeline'
import './timeline.css'

interface TimelineProps {
  timeline: BudgetTimeline
  retirementAge: number
  displayName: (flow: CashFlow) => string
  onEdit: (flow: CashFlow, returnId: string) => void
  onInspect?: (age: number) => void
}

function ChangePicker({ changes, reader }: { changes: number[]; reader: YearCursor }) {
  const t = useTranslations('setup.cashFlows.timeline')
  function jump(direction: 'previous' | 'next', age: number | undefined) {
    const back = direction === 'previous'
    const Icon = back ? StepBack : StepForward
    const label = age === undefined ? t(back ? 'first' : 'last') : t(direction, { age })
    return (
      <button
        type="button"
        className="budget-change"
        data-testid={`budget-${direction}-change`}
        disabled={age === undefined}
        title={label}
        aria-label={label}
        onClick={() => {
          if (age === undefined) return
          reader.cancel()
          reader.setSelection(age)
        }}
      >
        <Icon aria-hidden="true" size={16} />
        {age}
      </button>
    )
  }
  return (
    <div className="budget-change-picker">
      {jump(
        'previous',
        changes.findLast((age) => age < reader.age)
      )}
      <FanAgePicker reader={reader} currentAge={reader.ages[0]} />
      {jump(
        'next',
        changes.find((age) => age > reader.age)
      )}
    </div>
  )
}

function BudgetBars({ timeline, reader }: { timeline: BudgetTimeline; reader: YearCursor }) {
  const t = useTranslations('setup.cashFlows.timeline')
  const money = useMoney()
  const { age, events, index, preview } = reader
  const { years, ages } = timeline
  const peak = Math.max(1, ...years.map((year) => Math.max(year.income, year.expense)))
  const height = (amount: number) => (amount === 0 ? 0 : `max(2px, ${(amount / peak) * 49}%)`)
  const reading = (i: number) =>
    t('reading', {
      age: ages[i],
      income: money.full(years[i].income),
      expense: money.full(years[i].expense),
    })
  return (
    <div
      className="budget-bars"
      role="slider"
      tabIndex={0}
      aria-label={t('explore')}
      aria-valuemin={ages[0]}
      aria-valuemax={ages.at(-1)}
      aria-valuenow={age}
      aria-valuetext={reading(index)}
      {...events}
    >
      <YearColumns reader={reader}>
        {(i) => (
          <>
            <span className="budget-bar-in" style={{ height: height(years[i].income) }} />
            <span className="budget-bar-out" style={{ height: height(years[i].expense) }} />
          </>
        )}
      </YearColumns>
      {preview !== null && (
        <span className="budget-hover" aria-hidden="true">
          {reading(preview)}
        </span>
      )}
    </div>
  )
}

function Entry({
  entry,
  age,
  ages,
  name,
  onEdit,
}: {
  entry: BudgetTimeline['entries'][number]
  age: number
  ages: number[]
  name: string
  onEdit: TimelineProps['onEdit']
}) {
  const t = useTranslations('setup.cashFlows.timeline')
  const money = useMoney()
  const { flow, span, annual } = entry
  const status = budgetEntryStatus(entry, age)
  const id = `budget-entry-${flow.id}`
  const range = span
    ? span.start === span.end
      ? String(span.start)
      : `${span.start}–${span.end}`
    : '—'
  const value =
    status === 'active' ? `${flow.kind === 'expense' ? '−' : '+'}${money.full(annual)}` : t(status)
  const fraction = (count: number) => `${(count / ages.length) * 100}%`
  return (
    <li data-field-wrapper>
      <button
        type="button"
        id={id}
        className="budget-entry"
        data-entry={flow.id}
        data-status={status}
        data-flow-off={status === 'off' || undefined}
        data-kind={flow.kind}
        onClick={() => onEdit(flow, id)}
      >
        <span className="sr-only">{t('edit')} </span>
        <span className="budget-entry-name">{name}</span>
        <span className="budget-entry-value">{value}</span>
        <Pencil size={14} aria-hidden="true" />
        <span className="budget-entry-window">
          <span>
            <span className="sr-only">{t('ages')} </span>
            {range}
          </span>
          <span className="budget-track" aria-hidden="true">
            {span && (
              <span
                data-span
                style={{
                  left: fraction(span.start - ages[0]),
                  width: fraction(span.end - span.start + 1),
                }}
              />
            )}
            <span className="budget-mark" style={{ left: fraction(age - ages[0] + 0.5) }} />
          </span>
        </span>
      </button>
    </li>
  )
}

/** A local year choice is a way to inspect inputs. Only the explicit
 * Cash flow link moves the workspace's selected ledger year. */
export function CashFlowTimeline({
  timeline,
  retirementAge,
  displayName,
  onEdit,
  onInspect,
}: TimelineProps) {
  const t = useTranslations('setup.cashFlows.timeline')
  const money = useMoney()
  const { ages, changes, entries, years } = timeline
  const [picked, setPicked] = useState<number | null>(null)
  const reader = useYearCursor(ages, picked, retirementAge, setPicked, 'bars')
  const { age, expense, income, pension, closing, events } = years[reader.index]
  return (
    <details className="budget-timeline">
      <summary>
        <ChartNoAxesColumn size={17} aria-hidden="true" />
        {t('title')}
        <span>
          {ages[0]}–{ages.at(-1)}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div data-testid="cashflow-timeline">
        <ChangePicker reader={reader} changes={changes} />
        <div className="budget-data" aria-live="polite" aria-atomic="true">
          <span className="sr-only">{t('year', { age })}</span>
          <dl>
            <div>
              <dt>{t('income')}</dt>
              <dd data-testid="budget-income">{money.full(income)}</dd>
            </div>
            <div>
              <dt>{t('expense')}</dt>
              <dd data-testid="budget-spending">{money.full(expense)}</dd>
            </div>
          </dl>
        </div>
        <BudgetBars timeline={timeline} reader={reader} />
        <div className="budget-events" data-testid="budget-events" aria-live="polite">
          {events.map((event) =>
            event.type === 'retirement' ? (
              <p key="retirement">{t('retirement', { age })}</p>
            ) : (
              <p key={`flow-${event.flow.id}`}>
                <span>{t(event.type)}</span>
                <strong>{displayName(event.flow)}</strong>
                {event.type !== 'ends' && (
                  <span>
                    {event.flow.kind === 'expense' ? '−' : '+'}
                    {money.full(event.annual)}
                  </span>
                )}
              </p>
            )
          )}
        </div>
        <p className="budget-timeline-note">
          {pension > 0 && `${t('pension', { amount: money.full(pension) })} `}
          {closing > 0 && `${t('atClose', { amount: money.full(closing) })} `}
          {t('note')}
          {age < retirementAge && ` ${t('working')}`}
        </p>
        {onInspect && (
          <button
            className="budget-inspect"
            type="button"
            data-testid="budget-cashflow"
            onClick={() => onInspect(age)}
          >
            {t('cashflow', { age })}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
        <ul className="budget-entries" aria-label={t('year', { age })}>
          {entries.map((entry) => (
            <Entry
              key={entry.flow.id}
              entry={entry}
              age={age}
              ages={ages}
              name={displayName(entry.flow)}
              onEdit={onEdit}
            />
          ))}
        </ul>
      </div>
    </details>
  )
}
