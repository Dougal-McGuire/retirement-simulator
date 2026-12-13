'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InfoTip } from '@/components/ui/info-tip'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useMoney } from '@/lib/hooks/useMoney'
import { wholeNumberField } from './wholeNumberField'
import { parseWholeNumber } from '@/lib/utils/wholeNumber'
import { checkRange } from '@/lib/validation/fieldValidation'
import type { OneTimeIncome } from '@/types'
import { isValidFlowAmount } from './cashFlowDraftValidation'
import { FlowOffTag, FlowSwitch } from './FlowSwitch'
import type { OneOffIncomeEntry } from './oneOffIncomeFlows'
import { useGroupedNumber } from './useGroupedNumber'

interface OneTimeIncomeListProps {
  incomes: OneOffIncomeEntry[]
  minAge: number
  maxAge: number
  defaultAge: number
  creditLabel: (age: number) => string
  onAdd: (income: OneTimeIncome) => void
  onUpdate: (id: string, income: OneTimeIncome) => void
  onRemove: (id: string) => void
  onToggle: (id: string) => void
}

type Action =
  | { kind: 'add'; income?: undefined }
  | { kind: 'edit' | 'remove'; income: OneOffIncomeEntry }

/** A short list on the assets step. Adding or editing explicitly enters a
 * dialog so moving to the next step cannot quietly drop an unfinished row. */
export function OneTimeIncomeList({
  incomes,
  minAge,
  maxAge,
  defaultAge,
  creditLabel,
  onAdd,
  onUpdate,
  onRemove,
  onToggle,
}: OneTimeIncomeListProps) {
  const t = useTranslations('setup.assets.oneTimeIncomes')
  const flows = useTranslations('setup.cashFlows')
  const ui = useTranslations('ui')
  const money = useMoney()
  const [action, setAction] = useState<Action | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const add = useRef<HTMLButtonElement>(null)
  const ordered = [...incomes].sort(
    (a, b) => a.age - b.age || (a.name || '').localeCompare(b.name || '')
  )
  const switchedOff = incomes.filter((income) => !income.enabled).length
  const total = incomes.reduce(
    (sum, income) =>
      income.enabled && income.age >= minAge && income.age <= maxAge ? sum + income.amount : sum,
    0
  )
  const nameOf = (income: OneOffIncomeEntry) => income.name || ui('ageLabel', { age: income.age })
  const context = (income: OneOffIncomeEntry) =>
    [nameOf(income), ui('ageLabel', { age: income.age }), money.full(income.amount)].join(', ')

  function open(next: Action, button: HTMLButtonElement) {
    trigger.current = button
    setAction(next)
  }

  function description(action: Action) {
    if (action.kind === 'add') return t('help')
    if (action.kind === 'remove') return t('confirmRemove', { income: context(action.income) })
    return action.income.enabled ? context(action.income) : flows('switch.offHint')
  }

  return (
    <section className="setup-incomes" aria-labelledby="setup-incomes-title">
      <div className="setup-incomes-head">
        <h3 id="setup-incomes-title">{t('title')}</h3>
        <InfoTip label={t('title')} content={t('help')} side="bottom" />
        <Button
          type="button"
          ref={add}
          variant="outline"
          aria-haspopup="dialog"
          onClick={(event) => open({ kind: 'add' }, event.currentTarget)}
        >
          <Plus size={16} aria-hidden="true" />
          {t('add')}
        </Button>
      </div>
      {ordered.length === 0 ? (
        <p>{t('emptyHint')}</p>
      ) : (
        <>
          <ul>
            {ordered.map((income) => (
              <li
                key={income.id}
                data-testid={`one-time-income-row-${income.id}`}
                data-enabled={income.enabled}
              >
                <FlowSwitch
                  id={`one-time-income-switch-${income.id}`}
                  on={income.enabled}
                  name={nameOf(income)}
                  onToggle={() => onToggle(income.id)}
                />
                <div>
                  <strong>
                    {nameOf(income)}
                    {!income.enabled && <FlowOffTag testId={`one-time-income-off-${income.id}`} />}
                  </strong>
                  <p>
                    {ui('ageLabel', { age: income.age })}
                    {income.enabled && ` · ${creditLabel(income.age)}`}
                  </p>
                </div>
                <strong>{money.full(income.amount)}</strong>
                <div className="setup-income-actions">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-haspopup="dialog"
                    aria-label={`${t('edit')}: ${context(income)}`}
                    onClick={(event) => open({ kind: 'edit', income }, event.currentTarget)}
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-haspopup="dialog"
                    aria-label={`${t('remove')}: ${context(income)}`}
                    onClick={(event) => open({ kind: 'remove', income }, event.currentTarget)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="setup-incomes-total">
            <span>{t('summary')}</span>
            <strong>{money.full(total)}</strong>
          </div>
          {switchedOff > 0 && (
            <p data-testid="one-time-income-switched-off-summary">
              {flows('summary.switchedOff', { count: switchedOff })}
            </p>
          )}
        </>
      )}

      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) setAction(null)
        }}
      >
        <DialogContent
          className="setup-income-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const target = trigger.current?.isConnected ? trigger.current : add.current
            target?.focus()
          }}
          onPointerDownOutside={(event) => {
            if (action?.kind !== 'remove') event.preventDefault()
          }}
        >
          {action && (
            <>
              <DialogHeader>
                <DialogTitle>{t(action.kind)}</DialogTitle>
                <DialogDescription>{description(action)}</DialogDescription>
              </DialogHeader>
              {action.kind === 'remove' ? (
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setAction(null)}>
                    {t('cancel')}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      onRemove(action.income.id)
                      setAction(null)
                    }}
                  >
                    {t('remove')}
                  </Button>
                </DialogFooter>
              ) : (
                <IncomeForm
                  income={action.income}
                  details={action.income ? context(action.income) : undefined}
                  minAge={minAge}
                  maxAge={maxAge}
                  defaultAge={defaultAge}
                  creditLabel={creditLabel}
                  onCancel={() => setAction(null)}
                  onSave={(income) => {
                    if (action.income) onUpdate(action.income.id, income)
                    else onAdd(income)
                    setAction(null)
                  }}
                />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}

interface IncomeFormProps extends Pick<
  OneTimeIncomeListProps,
  'minAge' | 'maxAge' | 'defaultAge' | 'creditLabel'
> {
  income?: OneOffIncomeEntry
  details?: string
  onCancel: () => void
  onSave: (income: OneTimeIncome) => void
}

/** A form per dialog opening. Refused ages stay in their field. */
function IncomeForm({
  income,
  details,
  minAge,
  maxAge,
  defaultAge,
  creditLabel,
  onSave,
  onCancel,
}: IncomeFormProps) {
  const t = useTranslations('setup.assets.oneTimeIncomes')
  const errors = useTranslations('setup.cashFlows.errors')
  const validation = useTranslations('setup.validation')
  const amountField = useGroupedNumber(0)
  const [name, setName] = useState(income?.name ?? '')
  const [age, setAge] = useState(String(income?.age ?? defaultAge))
  const [amount, setAmount] = useState(() => (income ? amountField.format(income.amount) : ''))
  const [attempted, setAttempted] = useState(false)
  const [ageTouched, setAgeTouched] = useState(false)
  const years = parseWholeNumber(age)
  const value = Math.round(amountField.parse(amount))
  const ageIssue = checkRange(years, { min: minAge, max: maxAge, integer: true })
  const ageError = ageIssue && (ageTouched || attempted)
  const showCredit = !ageIssue && income?.enabled !== false
  const amountError = !isValidFlowAmount(value)
  const nameError = !name.trim()
  const label = (title: string) => (details ? `${title}: ${details}` : undefined)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAttempted(true)
    const issue = nameError ? 'name' : ageIssue ? 'age' : amountError ? 'amount' : null
    if (issue) {
      event.currentTarget.querySelector<HTMLInputElement>('#one-time-income-' + issue)?.focus()
      return
    }
    onSave({ name: name.trim(), age: years, amount: value })
  }

  return (
    <form onSubmit={save} noValidate>
      <div>
        <Label htmlFor="one-time-income-name">{t('nameLabel')}</Label>
        <Input
          id="one-time-income-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
          placeholder={t('namePlaceholder')}
          aria-label={label(t('nameLabel'))}
          required
          aria-invalid={(attempted && nameError) || undefined}
          aria-describedby={attempted && nameError ? 'one-time-income-name-error' : undefined}
        />
        {attempted && nameError && (
          <p id="one-time-income-name-error" role="alert">
            {errors('name')}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor="one-time-income-age">{t('ageLabel')}</Label>
        <Input
          id="one-time-income-age"
          value={age}
          type="text"
          inputMode="numeric"
          {...wholeNumberField({
            raw: age,
            current: income?.age ?? defaultAge,
            min: minAge,
            max: maxAge,
            onEdit: setAge,
          })}
          required
          onChange={(event) => setAge(event.target.value)}
          onBlur={() => setAgeTouched(true)}
          autoComplete="off"
          aria-label={label(t('ageLabel'))}
          aria-invalid={ageError || undefined}
          aria-describedby={ageError || showCredit ? 'one-time-income-credit' : undefined}
        />
        {ageError ? (
          <p id="one-time-income-credit" role="alert">
            {ageIssue === 'invalid'
              ? validation('wholeAge')
              : validation('ageRange', { min: minAge, max: maxAge })}
          </p>
        ) : (
          showCredit && <p id="one-time-income-credit">{creditLabel(years)}</p>
        )}
      </div>
      <div>
        <Label htmlFor="one-time-income-amount">{t('amountLabel')}</Label>
        <Input
          id="one-time-income-amount"
          ref={amountField.inputRef}
          value={amount}
          inputMode="numeric"
          autoComplete="off"
          required
          onChange={(event) => setAmount(amountField.handleChange(event).display)}
          aria-label={label(t('amountLabel'))}
          aria-invalid={(attempted && amountError) || undefined}
          aria-describedby={attempted && amountError ? 'one-time-income-amount-error' : undefined}
        />
        {attempted && amountError && (
          <p id="one-time-income-amount-error" role="alert">
            {errors('amount')}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" aria-label={label(t('save'))}>
          {t(income ? 'save' : 'add')}
        </Button>
      </DialogFooter>
    </form>
  )
}
