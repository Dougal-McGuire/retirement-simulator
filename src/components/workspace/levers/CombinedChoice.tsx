'use client'

import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import type { ScenarioId } from '@/lib/simulation/planInsights'

export interface TrialOption {
  id: ScenarioId
  name: string
  text: string
  enabled: boolean
  age?: number
  savings?: number
}

interface Props extends TrialOption {
  checked: boolean
  onChange: (include: boolean) => void
  children?: ReactNode
}

/** A control for editing a proposal is a sibling of the checkbox label.
 * A tap on the value must never also turn the change off. */
export function CombinedChoice({ id, name, text, enabled, checked, onChange, children }: Props) {
  const row = {
    className: 'ws-combine-choice',
    'data-checked': checked || undefined,
    'data-disabled': !enabled || undefined,
  }
  const choice = (
    <>
      <span className="ws-combine-box">
        <input
          type="checkbox"
          checked={checked}
          disabled={!enabled}
          aria-labelledby={`choice-${id}`}
          aria-describedby={`preview-${id}`}
          data-testid={`combine-${id}`}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <Check size={14} strokeWidth={3} aria-hidden="true" />
      </span>
      <strong id={`choice-${id}`}>{name}</strong>
    </>
  )
  if (children)
    return (
      <div {...row} data-picker>
        <label>{choice}</label>
        {children}
      </div>
    )
  return (
    <label {...row}>
      {choice}
      <span id={`preview-${id}`} className="ws-combine-preview">
        {text}
      </span>
    </label>
  )
}
