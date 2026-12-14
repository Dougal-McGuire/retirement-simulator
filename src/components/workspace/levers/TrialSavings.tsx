'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Pencil } from 'lucide-react'
import { useMoney } from '@/lib/hooks/useMoney'
import { useGroupedNumber } from '@/components/forms/fields/useGroupedNumber'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'

interface TrialSavingsProps {
  base: number
  amount: number
  preset: number
  text: string
  onChange: (amount: number) => void
}

export function TrialSavings(props: TrialSavingsProps) {
  const t = useTranslations('workspace.levers.combine.savings')
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="ws-combine-preview" data-testid="trial-savings">
          <span className="sr-only">{t('edit')} </span>
          <span id="preview-moreSavings">{props.text}</span>
          <Pencil size={14} aria-hidden="true" />
        </button>
      </DialogTrigger>
      <SavingsEntry
        {...props}
        onChange={(amount) => {
          props.onChange(amount)
          setOpen(false)
        }}
      />
    </Dialog>
  )
}

/** Only one amount is ever authoritative. A repeating monthly fraction
 * belongs in a caption, never in the value of an editable field. */
function SavingsForm({ base, amount, preset, onChange }: TrialSavingsProps) {
  const t = useTranslations('workspace.levers.combine.savings')
  const money = useMoney()
  const year = useGroupedNumber()
  const month = useGroupedNumber()
  const [entry, setEntry] = useState<{ field: 'month' | 'year'; raw: string }>(() => ({
    field: 'year',
    raw: year.format(amount),
  }))
  const parsed = year.parse(entry.raw)
  const annual = parsed * (entry.field === 'month' ? 12 : 1)
  const valid = Number.isSafeInteger(annual) && annual >= 0
  const estimate = valid && annual % 12 !== 0
  const note = 'trial-savings-note'
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) onChange(annual)
      }}
      className="ws-trial-saving-form"
    >
      <div className="ws-trial-saving-body">
        <div className="ws-trial-saving-head">
          <strong>{t('current', { annual: money.full(base) })}</strong>
          {preset > base && (
            <button
              type="button"
              className="ws-text-link"
              data-testid="trial-savings-preset"
              onClick={() => setEntry({ field: 'year', raw: year.format(preset) })}
            >
              {t('preset')}
            </button>
          )}
        </div>
        <div className="ws-trial-saving-fields">
          {(['year', 'month'] as const).map((field) => {
            const grouped = field === 'year' ? year : month
            const value =
              entry.field === field
                ? entry.raw
                : !valid
                  ? ''
                  : field === 'year'
                    ? year.format(annual)
                    : estimate
                      ? ''
                      : month.format(annual / 12)
            return (
              <label key={field}>
                <span>{t(field)}</span>
                <Input
                  ref={grouped.inputRef}
                  value={value}
                  id={`trial-savings-${field}`}
                  placeholder={
                    field === 'month' && estimate ? `≈ ${money.withCents(annual / 12)}` : undefined
                  }
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  onFocus={(event) => event.currentTarget.select()}
                  aria-invalid={(!valid && entry.field === field) || undefined}
                  aria-describedby={note}
                  onChange={(event) =>
                    setEntry({ field, raw: grouped.handleChange(event).display })
                  }
                />
              </label>
            )
          })}
        </div>
        <p id={note} role={valid ? 'status' : 'alert'}>
          {valid ? t('equivalent', { monthly: money.withCents(annual / 12) }) : t('invalid')}
        </p>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            {t('cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!valid} data-testid="trial-savings-use">
          {t('accept')}
        </Button>
      </DialogFooter>
    </form>
  )
}

function SavingsEntry(props: TrialSavingsProps) {
  const t = useTranslations('workspace.levers.combine.savings')
  return (
    <DialogContent
      className="proposal-dialog ws-trial-saving-dialog bg-card"
      data-testid="trial-savings-dialog"
      onOpenAutoFocus={(event) => {
        const input = document.getElementById('trial-savings-year')
        if (!input) return
        event.preventDefault()
        input.focus({ preventScroll: true })
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogDescription>{t('hint')}</DialogDescription>
      </DialogHeader>
      <SavingsForm {...props} />
    </DialogContent>
  )
}
