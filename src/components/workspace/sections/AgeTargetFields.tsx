import { useRef } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { unitStepField } from '@/components/forms/fields/wholeNumberField'
import { Input } from '@/components/ui/input'
import { useMoney } from '@/lib/hooks/useMoney'
import { ageTargets, plainBudget, type AgeTargetSettings } from '@/lib/validation/ageTargets'

const fields = {
  budget: 'budgetOverride',
  probability: 'probability',
  end: 'endOverride',
  maxAge: 'maxOverride',
} as const

type Name = keyof typeof fields
interface Props {
  targets: ReturnType<typeof ageTargets>
  settings: AgeTargetSettings
  edit: (change: Partial<AgeTargetSettings>) => void
  beforeEdit: (element: HTMLElement) => void
  paths: number
  historical: boolean
}

export function AgeTargetFields({ targets, settings, edit, beforeEdit, paths, historical }: Props) {
  const t = useTranslations('workspace.agePlanner')
  const locale = useLocale()
  const money = useMoney()
  const start = useRef(settings)

  function change(name: Name, text: string) {
    if (name === 'budget') edit({ budgetOverride: { text, locale } })
    else edit({ [fields[name]]: text })
  }

  function description(name: Name) {
    const { value, min, max, valid } = targets[name]
    if (!valid) {
      if (name === 'budget') return t('input.amount')
      if (name === 'probability') return t('input.target')
      return t('input.year', { min, max: max! })
    }
    switch (name) {
      case 'budget': {
        const { yearly, rounded } = targets.budget
        return (
          <span data-testid="age-year-budget">
            {t(rounded ? 'input.planAnnual' : 'input.annual', {
              amount: money.full(yearly, { cents: 'auto' }),
            })}
          </span>
        )
      }
      case 'probability':
        return (
          <span data-testid="age-success-count">
            {t(historical ? 'input.history' : 'input.paths', {
              hits: Math.ceil((value * paths) / 100),
              paths,
            })}
          </span>
        )
      case 'end':
        return t('input.years', { count: value - min + 1 })
      case 'maxAge':
        return value === min
          ? t('explore.at', { age: value })
          : t('input.range', { from: min, to: value })
    }
  }

  return (
    <div className="ws-age-targets">
      {(Object.keys(fields) as Name[]).map((name) => {
        const field = targets[name]
        const id = 'ws-age-' + name
        const property = fields[name]
        const display = (value: number) =>
          name === 'budget' ? plainBudget(value, locale) : String(value)
        const spin = unitStepField(
          {
            raw: field.raw,
            current: field.fallback,
            min: field.min,
            max: field.max,
            onEdit(raw) {
              change(name, display(Number(raw)))
            },
          },
          name === 'budget' ? targets.budget.displayed : field.value
        )

        return (
          <div className="ws-age-target" key={name}>
            <label htmlFor={id}>{t(name)}</label>
            <Input
              id={id}
              type="text"
              inputMode={name === 'budget' ? 'decimal' : 'numeric'}
              autoComplete="off"
              required
              value={field.raw}
              aria-describedby={id + '-note'}
              aria-invalid={!field.valid || undefined}
              {...spin}
              onFocus={() => {
                start.current = settings
              }}
              // Pasting the displayed digits over a rounded plan amount can
              // fire a native input event without changing the text.
              onInput={
                name === 'budget' && targets.budget.rounded
                  ? (event) => {
                      if (event.currentTarget.value === field.raw) change('budget', field.raw)
                    }
                  : undefined
              }
              onChange={(event) => change(name, event.target.value)}
              onBlur={() => {
                if (field.valid && field.raw !== display(field.value))
                  change(name, display(field.value))
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  beforeEdit(event.currentTarget)
                  edit({ [property]: start.current[property] })
                } else {
                  spin.onKeyDown(event)
                  if (event.defaultPrevented) beforeEdit(event.currentTarget)
                }
              }}
            />
            <div className="ws-age-note">
              <span id={id + '-note'} role={field.valid ? undefined : 'alert'}>
                {description(name)}
              </span>
              {name === 'maxAge' && !field.valid && targets.end.valid && (
                <button
                  type="button"
                  className="ws-text-link"
                  data-testid="age-use-latest"
                  aria-controls={id}
                  onClick={() => {
                    const input = document.getElementById(id)
                    if (input) {
                      input.focus({ preventScroll: true })
                      beforeEdit(input)
                    }
                    edit({ maxOverride: null })
                  }}
                >
                  {t('input.useLatest', { age: field.fallback })}
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
