import { ChevronDown, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { BudgetDraft } from '@/components/workspace/useWorkspaceUiStore'
import { localAmountDraft } from '@/lib/utils/groupedEntry'
import { useGroupedNumber } from '@/components/forms/fields/useGroupedNumber'

import { ageOption, CalendarYear } from '@/components/workspace/YearStepper'

interface AgeControlProps {
  testId?: string
  currentAge: number
  start: number
  end: number
  age: number | null
  onChange: (age: number | null) => void
}

export function StrategyAge({
  currentAge,
  start,
  end,
  age,
  onChange,
  testId = 'strategy-compare-age',
}: AgeControlProps) {
  const t = useTranslations('withdrawalPlanner.compare')
  const ages = Array.from({ length: end - start + 1 }, (_, index) => start + index)
  return (
    <div className="ws-strategy-age">
      <button
        type="button"
        aria-label={age === start ? t('average') : t('previous')}
        disabled={age === null}
        onClick={() => onChange(age !== null && age > start ? age - 1 : null)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <label>
        <span
          className="ws-strategy-period"
          aria-hidden="true"
          data-longest={t('age', { age: end })}
          data-average={t('average')}
        >
          <span>
            {age === null ? t('average') : t('age', { age })}
            {age !== null && <CalendarYear currentAge={currentAge} age={age} />}
          </span>
        </span>
        <select
          data-testid={testId}
          aria-label={t('period')}
          value={age ?? 'average'}
          onChange={(event) =>
            onChange(event.target.value === 'average' ? null : Number(event.target.value))
          }
        >
          <option value="average">{t('average')}</option>
          {ages.map((value) => (
            <option key={value} value={value}>
              {ageOption(t('age', { age: value }), value, currentAge)}
            </option>
          ))}
        </select>
        <ChevronDown size={14} aria-hidden="true" />
      </label>
      <button
        type="button"
        aria-label={age === null ? t('age', { age: start }) : t('next')}
        disabled={age === end}
        onClick={() => onChange(age === null ? start : age + 1)}
      >
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  )
}

interface BudgetControlProps {
  target: number
  targetLabel: string
  hint: string
  draft: BudgetDraft
  onDraft: (draft: BudgetDraft) => void
  custom: boolean
  onChange: (value: number | null) => void
}

/** Only an explicit submission replaces the threshold. In particular, never
 * feed the displayed rounded plan amount back into an otherwise exact test. */
export function StrategyBudget({
  target,
  targetLabel,
  hint,
  draft,
  onDraft,
  custom,
  onChange,
}: BudgetControlProps) {
  const t = useTranslations('withdrawalPlanner.compare')
  const field = useGroupedNumber(2)
  const reset = draft && custom ? t('restoreTest', { target: targetLabel }) : t('reset')
  const displayedTarget = Number(target.toFixed(2))
  const entry = draft && localAmountDraft(draft, field.locale)
  const value = entry?.display ?? (target > 0 ? field.format(displayedTarget) : '')
  return (
    <form
      className="ws-strategy-budget"
      onSubmit={(event) => {
        event.preventDefault()
        const amount = entry?.numeric ?? target
        if (!Number.isFinite(amount) || amount <= 0 || amount > Number.MAX_SAFE_INTEGER) {
          onDraft({ ...(draft ?? { display: value, locale: field.locale }), invalid: true })
          field.inputRef.current?.focus()
          return
        }
        // The plan can contain a fraction of a cent. A deliberate entry is
        // exact even when it looks the same as the rounded starting amount.
        if (draft !== null && amount !== target) onChange(amount)
        onDraft(null)
      }}
    >
      <label>
        <span className="ws-strategy-unit">{t('monthlyTarget')}</span>
        <input
          ref={field.inputRef}
          value={value}
          id="strategy-budget-target"
          data-testid="strategy-budget-target"
          aria-label={t('monthlyTarget')}
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={draft?.invalid || undefined}
          aria-describedby={hint}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            onDraft({
              display: field.handleChange(event).display,
              locale: field.locale,
              invalid: false,
            })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && draft !== null) {
              event.preventDefault()
              event.stopPropagation()
              onDraft(null)
            }
          }}
        />
      </label>
      <button type="submit" className="ws-strategy-check" data-testid="strategy-budget-submit">
        {t('check')}
      </button>
      {(custom || draft !== null) && (
        <button
          type="button"
          className="ws-strategy-reset"
          data-testid="strategy-budget-reset"
          aria-label={reset}
          title={reset}
          onClick={() => {
            onDraft(null)
            if (draft === null) onChange(null)
            field.inputRef.current?.focus()
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
      )}
    </form>
  )
}
