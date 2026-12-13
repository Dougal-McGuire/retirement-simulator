'use client'

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { parsePercentInput } from '@/lib/utils/numberFormat'
import { sliderEntryValue } from '@/lib/validation/fieldValidation'
import { revealFocusedField } from '@/components/workspace/edit/focusField'

interface SliderEntry {
  id: string
  markInvalid: (field: string, invalid: boolean) => void
  type: 'age' | 'percent'
  value: number
  valueLabel: string
  onValueChange: (value: number) => void
  bounds: { min: number; max: number }
  disabled?: boolean
  helpText?: string
}

type EntryDraft = {
  raw: string
  start: number
  applied: number
  refused: boolean
  plan: string | null
}

/** Use the live value while it makes sense. If a valid prefix becomes
 * invalid (12 → 12.3), the plan must not silently keep that prefix. */
export function useSliderEntry({
  id,
  type,
  value,
  valueLabel,
  onValueChange,
  bounds,
  disabled,
  helpText,
  markInvalid,
}: SliderEntry) {
  const format = useFormatter()
  const t = useTranslations('workspace.column')
  const plan = useSimulationStore((s) => s.activePlanId)
  const [draft, setDraft] = useState<EntryDraft | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  if (draft && (disabled || draft.plan !== plan || draft.applied !== value)) setDraft(null)
  const age = type === 'age'
  const display = (n: number) => format.number(n, { useGrouping: false, maximumFractionDigits: 2 })
  const activeError = Boolean(draft?.refused)
  useLayoutEffect(() => {
    if (!activeError) return
    markInvalid(id, true)
    return () => markInvalid(id, false)
  }, [activeError, id, markInvalid])
  const typed = !age && draft?.refused ? parsePercentInput(draft.raw) : NaN
  const correction = age
    ? 'exactAgeError'
    : typed >= bounds.min && typed <= bounds.max
      ? 'exactPrecisionError'
      : 'exactRateError'
  const errorId = `${id}-error`
  const unitId = `${id}-unit`
  const hintIds = [helpText && `${id}-help`, !age && unitId, activeError && errorId]
    .filter(Boolean)
    .join(' ')
  useLayoutEffect(() => {
    const input = inputRef.current
    if (!input || input !== document.activeElement) return
    // Wait for the group summary to reflect this change. Do not follow a
    // Tab or click which has already taken focus to a different control.
    const frame = requestAnimationFrame(() => {
      const panel = input.closest<HTMLElement>('.ws-panel-body')
      if (panel && input === document.activeElement) revealFocusedField(panel)
    })
    return () => cancelAnimationFrame(frame)
  }, [activeError])

  function edit(raw: string) {
    const start = draft?.start ?? value
    const parsed = sliderEntryValue(raw, bounds, type)
    const applied = parsed ?? start
    setDraft({ raw, start, applied, plan, refused: parsed === null && !!draft?.refused })
    if (applied !== value) onValueChange(applied)
  }
  function finish() {
    if (!draft) return true
    if (sliderEntryValue(draft.raw, bounds, type) === null) {
      setDraft({ ...draft, refused: true })
      return false
    }
    setDraft(null)
    return true
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && draft) {
      event.preventDefault()
      event.stopPropagation()
      if (value !== draft.start) onValueChange(draft.start)
      setDraft(null)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (finish()) event.currentTarget.blur()
    } else if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === 's' &&
      !event.altKey &&
      !event.shiftKey
    ) {
      if (!finish()) event.preventDefault()
    }
  }

  return {
    input: (
      <span className="ws-exact-value" data-percent={!age || undefined}>
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          inputMode={age ? 'numeric' : 'decimal'}
          enterKeyHint="done"
          autoComplete="off"
          value={draft?.raw ?? display(value)}
          disabled={disabled}
          aria-describedby={hintIds || undefined}
          aria-invalid={activeError || undefined}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => edit(event.currentTarget.value)}
          onKeyDown={onKeyDown}
          onBlur={finish}
        />
        {!age && <span id={unitId}>%</span>}
      </span>
    ),
    feedback: activeError && (
      <p id={errorId} role="alert" className="ws-exact-error">
        {t(correction, {
          min: display(bounds.min),
          max: display(bounds.max),
          current: valueLabel,
        })}
      </p>
    ),
  }
}
