'use client'

import { useState } from 'react'
import { Check, ChevronDown, LockKeyhole } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { MAX_COMPARISON_PLANS, type Plan } from '@/types'
import { planDisplayName } from '@/lib/plans/planName'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

const colors = ['var(--viz-1)', 'var(--viz-3)', 'var(--viz-5)'] as const
export function comparisonColor(index: number) {
  return colors[index] ?? colors[0]
}

interface SelectionProps {
  plans: Plan[]
  selected: string[]
  onSelect: (ids: string[]) => void
}

/** The active plan is always first. */
function toggle(ids: string[], id: string) {
  if (id === ids[0]) return ids
  if (ids.includes(id)) return ids.filter((entry) => entry !== id)
  return ids.length < MAX_COMPARISON_PLANS ? [...ids, id] : ids
}

/** With a larger library, stage the choices so trying different combinations
 * doesn't queue simulations. Closing the dialog discards the temporary list. */
function ChoosePlans({ plans, selected, onSelect }: SelectionProps) {
  const [choices, setChoices] = useState(selected)
  const t = useTranslations('simulationCompact.compare')
  const tPlans = useTranslations('plans')
  const full = choices.length >= MAX_COMPARISON_PLANS
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('choose')}</DialogTitle>
        <DialogDescription aria-live="polite">
          {full ? t('atLimit') : t('chooseHint', { max: MAX_COMPARISON_PLANS })}
        </DialogDescription>
      </DialogHeader>
      <div className="compare-choices">
        {plans.map((plan) => {
          const index = choices.indexOf(plan.id)
          const reference = index === 0
          return (
            <button
              type="button"
              key={plan.id}
              aria-pressed={index >= 0}
              disabled={reference || (full && index < 0)}
              onClick={() => setChoices((ids) => toggle(ids, plan.id))}
            >
              <span className="compare-choice-mark" aria-hidden="true">
                {reference ? <LockKeyhole size={15} /> : index > 0 && <Check size={16} />}
              </span>
              <span>
                {planDisplayName(plan, tPlans)}
                {reference && <small>{t('reference')}</small>}
              </span>
            </button>
          )
        })}
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            {tPlans('actions.cancel')}
          </Button>
        </DialogClose>
        <DialogClose asChild>
          <Button type="button" disabled={choices.length < 2} onClick={() => onSelect(choices)}>
            {t('applySelection', { count: choices.length })}
          </Button>
        </DialogClose>
      </DialogFooter>
    </>
  )
}

export function ComparePlans({
  plans,
  selected,
  onSelect,
  onDuplicate,
}: SelectionProps & { onDuplicate: () => void }) {
  const t = useTranslations('simulationCompact.compare')
  const tPlans = useTranslations('plans')
  if (plans.length > MAX_COMPARISON_PLANS) {
    return (
      <div className="compare-plans">
        <Dialog>
          <DialogTrigger asChild>
            <button
              type="button"
              className="workspace-button compare-choose"
              data-testid="compare-choose"
            >
              {t('choose')} · {selected.length}/{MAX_COMPARISON_PLANS}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          </DialogTrigger>
          <DialogContent className="compare-choice-dialog">
            <ChoosePlans plans={plans} selected={selected} onSelect={onSelect} />
          </DialogContent>
        </Dialog>
      </div>
    )
  }
  return (
    <div className="compare-plans">
      {plans.map((plan) => {
        const index = selected.indexOf(plan.id)
        const reference = index === 0
        const color = comparisonColor(index)
        return (
          <button
            key={plan.id}
            type="button"
            className="ds-chip compare-chip"
            aria-pressed={index >= 0}
            aria-disabled={reference}
            title={reference ? t('reference') : undefined}
            onClick={() => onSelect(toggle(selected, plan.id))}
            style={
              index > 0
                ? { background: color, borderColor: color, color: 'var(--on-hue)' }
                : undefined
            }
          >
            {reference ? (
              <LockKeyhole size={13} aria-hidden="true" />
            ) : index > 0 ? (
              <Check size={14} aria-hidden="true" />
            ) : null}
            <span>{planDisplayName(plan, tPlans)}</span>
          </button>
        )
      })}
      {plans.length < MAX_COMPARISON_PLANS && selected.length === plans.length && (
        <button type="button" className="compare-add" onClick={onDuplicate} title={t('copyHint')}>
          <span className="compare-long">{t('addPlan')}</span>
          <span className="compare-compact">{t('addShort')}</span>
        </button>
      )}
    </div>
  )
}
