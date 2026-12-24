'use client'

import { useContext, useImperativeHandle, useLayoutEffect, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { ArrowDownRight, ArrowUpRight, ChevronDown, Landmark } from 'lucide-react'
import {
  type CashFlow,
  type CashFlowKind,
  CASHFLOW_FREQUENCIES,
  INCOME_TAX_TREATMENTS,
  PENSION_TAX_MODES,
  isCashFlowFrequency,
  isIncomeTaxTreatment,
  isPensionTaxMode,
} from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { createFlowId } from '@/lib/plans/flowOps'
import { oneOffCreditLabel } from '@/lib/plans/flowWindow'
import {
  currentBaseYear,
  MAX_GROWTH_RATE,
  MAX_PENSION_INSURANCE_RATE,
  type PensionContext,
  yearForAge,
} from '@/lib/simulation/cashFlows'
import { monthFormatter, paymentYearMismatch } from '@/lib/plans/flowWindow'
import { flowDraft, saveFlowDraft, type FlowDraft } from './cashFlowEntry'
import {
  cashFlowDraftIssues,
  flowNumber,
  dateForAge,
  flowAge,
  type CashFlowDraftIssue,
} from './cashFlowDraftValidation'
import { PaymentCalendar, PaymentAges } from './PaymentDate'
import { PensionBasis } from './PensionBasis'
import { ChangeSignButton } from './ChangeSignButton'
import { useGroupedNumber } from './useGroupedNumber'
import { FlowPendingContext, type FlowEditorGuard } from './flowEditorGuard'
import { focusBudgetControl, revealPaymentAges } from './focusBudgetControl'

interface FormProps {
  flow?: CashFlow
  name?: string
  kind: CashFlowKind
  currentAge: number
  retirementAge: number
  endAge: number
  tax: PensionContext
  /** A health-insurance expense the plan already carries. */
  healthCost?: { name: string; amount: string }
  guard: FlowEditorGuard
  onSave: (item: CashFlow, restoreFocus: boolean) => void
  onCancel: () => void
}

const kinds = { expense: ArrowDownRight, income: ArrowUpRight, pension: Landmark } as const

/** Keep edits local until the whole entry is valid. There is only one form
 * per list so adding, editing and completing setup cannot race each other. */
export function CashFlowForm({
  flow,
  name = '',
  kind,
  currentAge,
  retirementAge,
  endAge,
  tax,
  healthCost,
  guard,
  onSave,
  onCancel,
}: FormProps) {
  const t = useTranslations('setup.cashFlows')
  const format = useFormatter()
  const amountField = useGroupedNumber(0)
  const money = useMoney()
  // The working copy can also change through Impact, Undo and other plan
  // actions while this form stays open. Own only the fields being edited.
  // Never write a captured amount or enabled flag back over a later change.
  const initial = flowDraft(flow, name, amountField.format, kind)
  const [edits, setEdits] = useState<Partial<FlowDraft>>({})
  const draft = { ...initial, ...edits }
  const [advanced, setAdvanced] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [pending, setPending] = useState<{ proceed: () => void; reason?: 'language' } | null>(null)
  const changeLanguage = pending?.reason === 'language'
  const patch = (change: Partial<FlowDraft>) => {
    const next = { ...edits, ...change }
    // Returning a field to its original value releases it to the plan again.
    for (const key of Object.keys(next) as Array<keyof FlowDraft>) {
      if (next[key] === initial[key]) delete next[key]
    }
    setEdits(next)
  }
  const dirty = (Object.keys(initial) as Array<keyof FlowDraft>).some(
    (key) => draft[key] !== initial[key]
  )
  const key = flow?.id ?? 'new'
  const notify = useContext(FlowPendingContext)?.setField
  const fieldId = (field: string) => `cashflow-${field}-${key}`
  const editing = !!flow
  const pension = draft.kind === 'pension'
  const income = draft.kind === 'income'
  const once = draft.frequency === 'once'
  const retirementBudget = !pension && !income && !once && !draft.startAge && !draft.endAge
  const share = pension && draft.pensionTaxMode === 'share'
  const start = flowAge(draft.startAge) ?? (pension ? tax.legalRetirementAge : currentAge)
  const end = once ? start : (flowAge(draft.endAge) ?? endAge)
  const baseYear = tax.baseYear ?? currentBaseYear()
  const mismatch =
    once && draft.startDate
      ? paymentYearMismatch(
          draft.startDate,
          start,
          { currentAge, legalRetirementAge: tax.legalRetirementAge },
          baseYear
        )
      : null
  const amount = amountField.parse(draft.amount)
  const issues = cashFlowDraftIssues({
    name: draft.name,
    amount,
    once,
    startDate: draft.startDate,
    startAge: draft.startAge,
    endAge: draft.endAge,
    pensionStart: pension ? tax.legalRetirementAge : undefined,
    growthRate: draft.growthRate,
    taxablePortion: share ? draft.taxablePortion : undefined,
    insuranceRate: pension ? draft.insuranceRate : undefined,
  })
  // Isolate one year's extra growth on the entered amount. A linked
  // amount is in today's euros, an unlinked amount in nominal euros.
  const growth = flowNumber(draft.growthRate)
  const afterYear =
    !once && growth && !issues.includes('amount') && !issues.includes('growth')
      ? amount + (amount * growth) / 100
      : null
  const from = Math.max(start, currentAge)
  const to = Math.min(end, endAge)
  const paidAges =
    from <= to && !issues.some((issue) => ['start', 'end', 'order'].includes(issue))
      ? { start, from, to }
      : null
  const incomplete = issues.length > 0
  useLayoutEffect(() => {
    if (!notify || !dirty) return
    notify({ field: `cashflow-name-${key}`, invalid: incomplete })
    return () => notify(null)
  }, [dirty, key, incomplete, notify])

  const invalid = (issue: CashFlowDraftIssue) => attempted && issues.includes(issue)
  const issueField = (issue: CashFlowDraftIssue) => (issue === 'order' ? 'end' : issue)
  const errorId = (issue: CashFlowDraftIssue) => `${fieldId(issueField(issue))}-error`
  const validation = (issue: CashFlowDraftIssue, hint?: string) => ({
    'aria-invalid': invalid(issue) || undefined,
    'aria-describedby': invalid(issue) ? errorId(issue) : hint,
  })
  const message = (issue: CashFlowDraftIssue) =>
    invalid(issue) ? (
      <p role="alert" id={errorId(issue)} data-testid={errorId(issue)}>
        {t(`errors.${issue}`, {
          age: start,
          limit: 100 * (issue === 'insurance' ? MAX_PENSION_INSURANCE_RATE : MAX_GROWTH_RATE),
        })}
      </p>
    ) : null

  function changeStart(startAge: string) {
    patch({
      startAge,
      startDate: once ? dateForAge(startAge, draft.startDate, currentAge, baseYear) : '',
    })
  }
  function changeKind(next: CashFlowKind) {
    if (draft.kind === next) return
    patch({
      kind: next,
      ...(next === 'pension'
        ? { inflationLinked: false, frequency: once ? 'monthly' : draft.frequency }
        : pension
          ? { inflationLinked: true }
          : {}),
    })
  }

  function save(proceed?: () => void, restoreFocus = !proceed): string | null {
    setPending(null)
    if (issues.length) {
      setAttempted(true)
      if (issues.some((issue) => ['growth', 'taxable', 'insurance'].includes(issue)))
        setAdvanced(true)
      return fieldId(issueField(issues[0]))
    }
    onSave(saveFlowDraft(draft, amount, flow?.id ?? createFlowId()), restoreFocus)
    proceed?.()
    return null
  }
  // Only submissions inside the form restore an invalid field here. Plan
  // commands reveal and focus it via openEditor, even on a folded phone.
  function submit(proceed?: () => void) {
    const invalidField = save(proceed)
    if (invalidField) focusBudgetControl(invalidField)
  }
  function leave(proceed: () => void, reason?: 'language') {
    if (dirty) setPending({ proceed, reason })
    else proceed()
  }
  useImperativeHandle(guard, () => ({
    pendingItem: () =>
      dirty
        ? {
            name: draft.name.trim() || name || t(`kind.${draft.kind}`),
            // An uncommitted item has no permanent id yet. Only save()
            // allocates one, even if the preview is opened several times.
            flow: incomplete ? null : saveFlowDraft(draft, amount, key),
          }
        : null,
    leave,
    commit: (restoreFocus) => (dirty ? save(undefined, restoreFocus) : null),
  }))

  function periodHint() {
    if (flow?.enabled === false) return t('switch.offHint')
    if (issues.some((issue) => ['start', 'end', 'order', 'date'].includes(issue))) return null
    if (income && once)
      return oneOffCreditLabel(start, currentAge, endAge, tax.oneOffIncomeTiming, t)
    if (start > endAge || end < currentAge)
      return t('editor.outside', { from: currentAge, to: endAge })
    if (once) return t('editor.expenseAt', { age: start })
    if (pension && !draft.startAge) return t('editor.follows', { age: start })
    if (!pension && !income && !once) {
      return retirementBudget ? t('editor.budget', { age: retirementAge }) : t('editor.scheduled')
    }
    return null
  }
  const hint = periodHint()
  const endIssue = invalid('order') ? 'order' : 'end'
  const action = t(editing ? 'actions.save' : 'actions.add')
  return (
    <>
      <form
        className="budget-form"
        noValidate
        aria-label={editing ? t('editor.edit', { name }) : action}
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        onKeyDown={(event) => {
          if (
            event.key !== 'Escape' ||
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            !(event.target instanceof Node && event.currentTarget.contains(event.target))
          )
            return
          event.preventDefault()
          leave(onCancel)
        }}
      >
        <div className="budget-kinds" role="group" aria-label={t('editor.kind')}>
          {(['expense', 'income', 'pension'] as const).map((item) => {
            const Icon = kinds[item]
            return (
              <button
                key={item}
                type="button"
                aria-pressed={draft.kind === item}
                data-testid={editing ? undefined : `cashflow-kind-${item}`}
                onClick={() => changeKind(item)}
              >
                <Icon size={15} aria-hidden="true" />
                {t(`kind.${item}`)}
              </button>
            )
          })}
        </div>
        <div className="budget-field">
          <Label htmlFor={fieldId('name')}>{t('fields.name')}</Label>
          <Input
            id={fieldId('name')}
            value={draft.name}
            autoComplete="off"
            placeholder={t(`editor.example.${draft.kind}`)}
            {...validation('name')}
            onChange={(event) => patch({ name: event.target.value })}
          />
          {message('name')}
        </div>
        <div className="budget-pair">
          <div className="budget-field">
            <Label htmlFor={fieldId('amount')}>
              {pension ? t('editor.gross') : t('fields.amount')}
            </Label>
            <Input
              id={fieldId('amount')}
              ref={amountField.inputRef}
              value={draft.amount}
              inputMode="numeric"
              autoComplete="off"
              {...validation('amount')}
              onChange={(event) => patch({ amount: amountField.handleChange(event).display })}
            />
            {message('amount')}
          </div>
          <div className="budget-field">
            <Label htmlFor={fieldId('frequency')}>{t('fields.frequency')}</Label>
            <Select
              value={draft.frequency}
              onValueChange={(value) => {
                if (!isCashFlowFrequency(value)) return
                patch({ frequency: value })
                if (value === 'once') revealPaymentAges(fieldId('frequency'))
              }}
            >
              <SelectTrigger id={fieldId('frequency')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CASHFLOW_FREQUENCIES.filter((value) => !pension || value !== 'once').map(
                  (value) => (
                    <SelectItem key={value} value={value}>
                      {t(`frequency.${value}`)}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="budget-period">
          <div className="budget-pair" data-once={once || undefined}>
            <div className="budget-field">
              <Label htmlFor={fieldId('start')}>
                {t(once ? 'fields.atAge' : 'fields.startAge')}
              </Label>
              <Input
                id={fieldId('start')}
                inputMode="numeric"
                autoComplete="off"
                value={draft.startAge}
                {...validation('start', hint ? fieldId('credit') : undefined)}
                placeholder={String(
                  retirementBudget ? retirementAge : pension ? tax.legalRetirementAge : currentAge
                )}
                onChange={(event) => changeStart(event.target.value)}
              />
              {message('start')}
            </div>
            {once ? (
              <PaymentCalendar
                fieldId={fieldId}
                currentAge={currentAge}
                baseYear={baseYear}
                endAge={endAge}
                date={draft.startDate}
                validation={validation('date', fieldId('date-hint'))}
                error={message('date')}
                onChange={patch}
              />
            ) : (
              <div className="budget-field">
                <Label htmlFor={fieldId('end')}>{t('fields.endAge')}</Label>
                <Input
                  id={fieldId('end')}
                  inputMode="numeric"
                  autoComplete="off"
                  value={draft.endAge}
                  placeholder={String(endAge)}
                  {...validation(endIssue)}
                  onChange={(event) => patch({ endAge: event.target.value })}
                />
                {message(endIssue)}
              </div>
            )}
          </div>
          {once && (
            <PaymentAges
              age={start}
              currentAge={currentAge}
              retirementAge={retirementAge}
              pensionAge={tax.legalRetirementAge}
              endAge={endAge}
              onChoose={changeStart}
            />
          )}
          {hint && (
            <p id={fieldId('credit')} role={once ? 'status' : undefined}>
              {hint}
            </p>
          )}
          {once && (
            <div className="budget-calendar-hint">
              {mismatch ? (
                <div data-testid="payment-year-difference" className="budget-date-resolution">
                  <p id={fieldId('date-hint')} role="status">
                    {t('fields.paymentMismatch', {
                      age: start,
                      year: String(mismatch.year),
                      date: monthFormatter(format)(draft.startDate),
                    })}
                  </p>
                  <button
                    type="button"
                    data-testid="payment-keep-age"
                    onClick={() => {
                      patch({
                        startDate: dateForAge(String(start), draft.startDate, currentAge, baseYear),
                      })
                      focusBudgetControl(fieldId('date-year'))
                    }}
                  >
                    {t('fields.paymentKeepAge', { year: String(mismatch.year) })}
                  </button>
                  {mismatch.dateAge >= currentAge && mismatch.dateAge <= endAge ? (
                    <button
                      type="button"
                      data-testid="payment-keep-year"
                      onClick={() => {
                        changeStart(String(mismatch.dateAge))
                        focusBudgetControl(fieldId('start'))
                      }}
                    >
                      {t('fields.paymentKeepYear', { age: mismatch.dateAge })}
                    </button>
                  ) : (
                    <p>{t('fields.paymentOutside')}</p>
                  )}
                </div>
              ) : (
                <p id={fieldId('date-hint')}>{t('fields.startDateHint')}</p>
              )}
              {draft.startDate && (
                <button
                  type="button"
                  data-testid="payment-clear-date"
                  onClick={() => {
                    patch({ startDate: '' })
                    focusBudgetControl(fieldId('date'))
                  }}
                >
                  {t('fields.clearDate')}
                </button>
              )}
            </div>
          )}
        </div>
        {pension && flow?.startOptions && (
          <div className="budget-field" role="group" aria-label={t('pension.startOptions')}>
            <span aria-hidden="true">{t('pension.startOptions')}</span>
            <div className="budget-starts" data-testid="pension-starts">
              {flow.startOptions.map((option) => {
                // The statement quotes months; this entry may count in years.
                const value = option.amount * (draft.frequency === 'annual' ? 12 : 1)
                return (
                  <button
                    key={option.age}
                    type="button"
                    aria-pressed={start === option.age && Math.round(amount) === Math.round(value)}
                    onClick={() =>
                      patch({
                        startAge: String(option.age),
                        amount: amountField.format(Math.round(value)),
                      })
                    }
                  >
                    <strong>{money.full(value)}</strong>
                    <span>
                      {t(
                        option.estimated ? 'pension.startOptionEstimated' : 'pension.startOption',
                        {
                          age: option.age,
                        }
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {pension && (
          <PensionBasis
            id={fieldId('basis')}
            linked={draft.inflationLinked}
            amount={issues.includes('amount') ? 0 : amount}
            growthRate={issues.includes('growth') ? 0 : (growth ?? 0) / 100}
            ages={paidAges}
            currentAge={currentAge}
            expectedInflation={tax.expectedInflation ?? 0}
            onChange={(inflationLinked) => patch({ inflationLinked })}
          />
        )}
        <div className="budget-options">
          <button
            type="button"
            aria-expanded={advanced}
            aria-controls={fieldId('options')}
            onClick={() => setAdvanced(!advanced)}
          >
            <ChevronDown size={16} aria-hidden="true" />
            {t(advanced ? 'advanced.hide' : 'advanced.show')}
          </button>
          <div id={fieldId('options')} hidden={!advanced}>
            {advanced && (
              <>
                {!pension && (
                  <div className="budget-field">
                    <label className="budget-index">
                      <input
                        type="checkbox"
                        checked={draft.inflationLinked}
                        aria-describedby={fieldId('index-hint')}
                        onChange={(event) => patch({ inflationLinked: event.target.checked })}
                      />
                      {t('fields.inflationLinked')}
                    </label>
                    <p id={fieldId('index-hint')}>
                      {t(
                        draft.inflationLinked
                          ? 'fields.inflationLinkedOn'
                          : 'fields.inflationLinkedOff'
                      )}
                    </p>
                  </div>
                )}
                {!once && (
                  <div className="budget-field">
                    <Label htmlFor={fieldId('growth')}>{t('fields.growthRate')}</Label>
                    <div className="signed-number">
                      <ChangeSignButton
                        id={fieldId('growth')}
                        label={t('fields.growthRate')}
                        onEdit={(growthRate) => patch({ growthRate })}
                      />
                      <Input
                        id={fieldId('growth')}
                        inputMode="decimal"
                        value={draft.growthRate}
                        {...validation(
                          'growth',
                          [fieldId('growth-hint'), afterYear !== null && fieldId('growth-example')]
                            .filter(Boolean)
                            .join(' ')
                        )}
                        placeholder="0"
                        onChange={(event) => patch({ growthRate: event.target.value })}
                      />
                    </div>
                    {message('growth')}
                    <p id={fieldId('growth-hint')}>
                      {t(
                        draft.inflationLinked ? 'fields.growthRateHint' : 'fields.nominalGrowthHint'
                      )}
                    </p>
                    {afterYear !== null && (
                      <div
                        className="budget-growth-example"
                        data-testid="cashflow-growth-example"
                        id={fieldId('growth-example')}
                        aria-live="polite"
                        aria-atomic="true"
                      >
                        <span>
                          {t(draft.inflationLinked ? 'fields.growthReal' : 'fields.growthNominal')}
                        </span>
                        <strong>
                          {money.full(amount)} <span aria-hidden="true">→</span>
                          <span className="sr-only">{t('fields.growthTo')}</span>{' '}
                          {money.full(afterYear, { cents: !Number.isInteger(afterYear) })}
                        </strong>
                      </div>
                    )}
                  </div>
                )}
                {pension && (
                  <div className="budget-field">
                    <Label htmlFor={fieldId('pension-tax')}>{t('fields.pensionTaxMode')}</Label>
                    <Select
                      value={draft.pensionTaxMode}
                      onValueChange={(value) => {
                        if (isPensionTaxMode(value)) patch({ pensionTaxMode: value })
                      }}
                    >
                      <SelectTrigger
                        id={fieldId('pension-tax')}
                        aria-describedby={share ? undefined : fieldId('pension-hint')}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PENSION_TAX_MODES.map((mode) => (
                          <SelectItem key={mode} value={mode}>
                            {t(`fields.pensionTaxModeOptions.${mode}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {!share && (
                      <p id={fieldId('pension-hint')}>
                        {t('fields.pensionTaxModeHint', {
                          year: yearForAge(
                            issues.includes('start') ? tax.legalRetirementAge : start,
                            currentAge,
                            tax
                          ),
                        })}
                      </p>
                    )}
                  </div>
                )}
                {share && (
                  <div className="budget-field">
                    <Label htmlFor={fieldId('taxable')}>{t('fields.taxablePortion')}</Label>
                    <Input
                      id={fieldId('taxable')}
                      inputMode="decimal"
                      value={draft.taxablePortion}
                      placeholder={String(Math.round((tax.pensionTaxablePortion ?? 0) * 100))}
                      {...validation('taxable', fieldId('taxable-hint'))}
                      onChange={(event) => patch({ taxablePortion: event.target.value })}
                    />
                    {message('taxable')}
                    <p id={fieldId('taxable-hint')}>
                      {t('fields.taxablePortionHint', {
                        portion: format.number(tax.pensionTaxablePortion ?? 0, {
                          style: 'percent',
                          maximumFractionDigits: 2,
                        }),
                      })}
                    </p>
                  </div>
                )}
                {pension && (
                  <div className="budget-field">
                    <Label htmlFor={fieldId('insurance')}>{t('fields.insuranceRate')}</Label>
                    <Input
                      id={fieldId('insurance')}
                      inputMode="decimal"
                      value={draft.insuranceRate}
                      placeholder="0"
                      {...validation('insurance', fieldId('insurance-hint'))}
                      onChange={(event) => patch({ insuranceRate: event.target.value })}
                    />
                    {message('insurance')}
                    {healthCost && (flowNumber(draft.insuranceRate) ?? 0) > 0 && (
                      <p role="status" data-testid="cashflow-insurance-double">
                        <strong>{t('fields.insuranceDouble', healthCost)}</strong>
                      </p>
                    )}
                    <p id={fieldId('insurance-hint')}>{t('fields.insuranceRateHint')}</p>
                  </div>
                )}
                {income && (
                  <div className="budget-field">
                    <Label htmlFor={fieldId('tax')}>{t('fields.taxTreatment')}</Label>
                    <Select
                      value={draft.taxTreatment}
                      onValueChange={(value) => {
                        if (isIncomeTaxTreatment(value)) patch({ taxTreatment: value })
                      }}
                    >
                      <SelectTrigger id={fieldId('tax')} aria-describedby={fieldId('tax-hint')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INCOME_TAX_TREATMENTS.map((mode) => (
                          <SelectItem key={mode} value={mode}>
                            {t(`fields.taxTreatmentOptions.${mode}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p id={fieldId('tax-hint')}>{t('fields.taxTreatmentHint')}</p>
                  </div>
                )}
                <div className="budget-field">
                  <Label htmlFor={fieldId('note')}>{t('fields.note')}</Label>
                  <Input
                    id={fieldId('note')}
                    maxLength={240}
                    value={draft.note}
                    placeholder={t('fields.notePlaceholder')}
                    onChange={(event) => patch({ note: event.target.value })}
                  />
                </div>
              </>
            )}
          </div>
        </div>
        <div className="budget-actions">
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('actions.cancel')}
          </Button>
          <Button type="submit" data-testid={editing ? `cashflow-save-${key}` : 'cashflow-add'}>
            {editing ? t('actions.apply') : action}
          </Button>
        </div>
      </form>
      {pending && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setPending(null)
              focusBudgetControl(fieldId('name'))
            }
          }}
        >
          <DialogContent
            className="budget-confirm"
            onCloseAutoFocus={(event) => {
              // Restore the name if the user cancelled. When they continue,
              // the next step or row takes over focus.
              event.preventDefault()
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {t(changeLanguage ? 'editor.languageTitle' : 'editor.pendingTitle')}
              </DialogTitle>
              <DialogDescription>
                {t(changeLanguage ? 'editor.languagePending' : 'editor.pending', {
                  name: draft.name.trim() || name || t(`kind.${draft.kind}`),
                })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setPending(null)
                  focusBudgetControl(fieldId('name'))
                }}
              >
                {t('editor.keep')}
              </Button>
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setPending(null)
                  pending.proceed()
                }}
              >
                {t(changeLanguage ? 'editor.languageDiscard' : 'editor.discard')}
              </Button>
              <Button type="button" onClick={() => submit(pending.proceed)}>
                {changeLanguage ? t('editor.languageApply') : action}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
