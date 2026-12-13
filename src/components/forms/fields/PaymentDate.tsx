'use client'

import type { AriaAttributes, ReactNode } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { joinMonth, splitMonth } from './cashFlowDraftValidation'

const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))

interface CalendarProps {
  fieldId: (field: string) => string
  currentAge: number
  baseYear: number
  endAge: number
  date: string
  validation: Pick<AriaAttributes, 'aria-invalid' | 'aria-describedby'>
  error: ReactNode
  onChange: (change: { startDate: string; startAge?: string }) => void
}

export function PaymentCalendar({
  fieldId,
  currentAge,
  baseYear,
  endAge,
  date,
  validation,
  error,
  onChange,
}: CalendarProps) {
  const t = useTranslations('setup.cashFlows.fields')
  const format = useFormatter()
  const { year, month } = splitMonth(date)
  const years = Array.from({ length: Math.max(0, endAge - currentAge) + 1 }, (_, index) =>
    String(baseYear + index)
  )
  if (year && !years.includes(year)) years.unshift(year)

  function change(nextYear: string, nextMonth: string) {
    // Older entries may have a different calendar reference. Changing or
    // removing just the month must leave the recorded age untouched.
    onChange({
      startDate: joinMonth(nextYear, nextMonth),
      ...(nextYear && nextYear !== year
        ? { startAge: String(currentAge + Number(nextYear) - baseYear) }
        : {}),
    })
  }
  return (
    <fieldset className="budget-field budget-date" aria-describedby={fieldId('date-hint')}>
      <legend>{t('startDate')}</legend>
      <div>
        <select
          id={fieldId('date')}
          aria-label={t('startMonth')}
          value={month}
          {...validation}
          onChange={(event) => change(year, event.target.value)}
        >
          <option value="">{t('noMonth')}</option>
          {months.map((value) => (
            <option key={value} value={value}>
              {format.dateTime(new Date(2000, Number(value) - 1, 1), { month: 'long' })}
            </option>
          ))}
        </select>
        <select
          id={fieldId('date-year')}
          aria-label={t('startYear')}
          value={year}
          {...validation}
          onChange={(event) => change(event.target.value, month)}
        >
          <option value="">{t('noYear')}</option>
          {years.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      {error}
    </fieldset>
  )
}

/** These set a fixed age, just like typing it. Keep only distinct milestones
 * in the plan, and prefer retirement when it coincides with pension age. */
export function PaymentAges({
  age,
  currentAge,
  retirementAge,
  pensionAge,
  endAge,
  onChoose,
}: {
  age: number
  currentAge: number
  retirementAge: number
  pensionAge: number
  endAge: number
  onChoose: (age: string) => void
}) {
  const t = useTranslations('setup.cashFlows.fields')
  const milestones = [
    { label: t('atRetirement'), value: retirementAge },
    { label: t('atPension'), value: pensionAge },
    { label: t('atEnd'), value: endAge },
  ]
    .filter(
      ({ value }, index, list) =>
        value >= currentAge &&
        value <= endAge &&
        list.findIndex((entry) => entry.value === value) === index
    )
    .sort((a, b) => a.value - b.value)
  if (!milestones.length) return null
  return (
    <div
      role="group"
      aria-label={t('selectAge')}
      data-testid="payment-ages"
      className="budget-payment-ages"
    >
      {milestones.map(({ label, value }) => (
        <button
          key={value}
          type="button"
          aria-pressed={age === value}
          onClick={() => onChoose(String(value))}
        >
          {label} <strong>{value}</strong>
        </button>
      ))}
    </div>
  )
}
