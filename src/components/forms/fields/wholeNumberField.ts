import type { KeyboardEvent } from 'react'
import { parseWholeNumber, stepWholeNumber } from '@/lib/utils/wholeNumber'

interface UnitStepField {
  raw: string
  current: number
  min?: number
  max?: number
  onEdit: (text: string) => void
}

/** Named spinbutton behaviour on a text field. Retain the actual string
 * instead of letting the browser silently delete part of an age. */
export function wholeNumberField(props: UnitStepField) {
  return unitStepField(props, parseWholeNumber(props.raw))
}

/** Reuse the same keyboard and ARIA behaviour for whole-unit steps
 * over an already parsed field, including a budget entered with cents. */
export function unitStepField({ raw, current, min, max, onEdit }: UnitStepField, entered: number) {
  const usable =
    Number.isFinite(entered) &&
    (min === undefined || entered >= min) &&
    (max === undefined || entered <= max)
  return {
    role: 'spinbutton',
    'aria-valuemin': min,
    'aria-valuemax': max,
    'aria-valuenow': usable ? entered : current,
    'aria-valuetext': usable ? undefined : raw,
    onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
      if (
        event.nativeEvent.isComposing ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return
      if (raw.trim() && !Number.isFinite(entered)) return
      const next = stepWholeNumber(event.key, Number.isFinite(entered) ? entered : current, {
        min,
        max,
      })
      if (next === undefined) return
      event.preventDefault()
      if (!Object.is(entered, next)) onEdit(String(next))
    },
  } as const
}
