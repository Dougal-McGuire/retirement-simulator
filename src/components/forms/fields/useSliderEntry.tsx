'use client'

import { useLayoutEffect, useState, type KeyboardEvent } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { parsePercentInput } from '@/lib/utils/numberFormat'
import { sliderEntryValue, type SliderEntryKind } from '@/lib/validation/fieldValidation'
import { useAssumptionIssue } from './AssumptionIssues'
import { ChangeSignButton } from './ChangeSignButton'
import { RevertEntry } from './RevertEntry'

interface SliderEntry {
  id: string
  label: string
  markInvalid?: (field: string, invalid: boolean) => void
  type: SliderEntryKind
  value: number
  valueLabel: string
  onValueChange: (value: number) => void
  bounds: { min: number; max: number }
  disabled?: boolean
  helpText?: string
  detailId?: string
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
  label,
  type,
  value,
  valueLabel,
  onValueChange,
  bounds,
  disabled,
  helpText,
  detailId,
  markInvalid,
}: SliderEntry) {
  const locale = useLocale()
  const format = useFormatter()
  const t = useTranslations('workspace.column')
  const plan = useSimulationStore((s) => s.activePlanId)
  const [draft, setDraft] = useState<EntryDraft | null>(null)
  if (draft && (disabled || draft.plan !== plan || draft.applied !== value)) setDraft(null)
  const percent = type === 'percent'
  const signed = percent && bounds.min < 0
  const display = (n: number) => format.number(n, { useGrouping: false, maximumFractionDigits: 2 })
  const activeError = Boolean(draft?.refused)
  useLayoutEffect(() => {
    if (!activeError || !markInvalid) return
    markInvalid(id, true)
    return () => markInvalid(id, false)
  }, [activeError, id, markInvalid])
  const typed = percent && draft?.refused ? parsePercentInput(draft.raw) : NaN
  const correction =
    type === 'age'
      ? 'exactAgeError'
      : type === 'count'
        ? 'exactCountError'
        : typed >= bounds.min && typed <= bounds.max
          ? 'exactPrecisionError'
          : 'exactRateError'
  const errorId = `${id}-error`
  const unitId = `${id}-unit`
  const hintIds = [helpText && `${id}-help`, detailId, percent && unitId, activeError && errorId]
    .filter(Boolean)
    .join(' ')

  function edit(raw: string) {
    const start = draft?.start ?? value
    const parsed = sliderEntryValue(raw, bounds, type, locale)
    const applied = parsed ?? start
    setDraft({ raw, start, applied, plan, refused: parsed === null && !!draft?.refused })
    if (applied !== value) onValueChange(applied)
  }
  function finish() {
    if (!draft) return true
    if (sliderEntryValue(draft.raw, bounds, type, locale) === null) {
      setDraft({ ...draft, refused: true })
      return false
    }
    setDraft(null)
    return true
  }
  function cancel() {
    if (draft && !Object.is(value, draft.start)) onValueChange(draft.start)
    setDraft(null)
  }
  useAssumptionIssue(`${id}-input`, activeError, cancel)

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && draft) {
      event.preventDefault()
      event.stopPropagation()
      cancel()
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
      <span
        className={signed ? 'ws-exact-value signed-number' : 'ws-exact-value'}
        data-percent={percent || undefined}
        data-count={type === 'count' || undefined}
      >
        {signed && (
          <ChangeSignButton id={`${id}-input`} label={label} disabled={disabled} onEdit={edit} />
        )}
        <input
          id={`${id}-input`}
          type="text"
          inputMode={percent ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          autoComplete="off"
          value={draft?.raw ?? display(value)}
          disabled={disabled}
          aria-describedby={hintIds || undefined}
          aria-invalid={activeError || undefined}
          data-accepted-value={activeError ? valueLabel : undefined}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => edit(event.currentTarget.value)}
          onKeyDown={onKeyDown}
          onBlur={finish}
        />
        {percent && <span id={unitId}>%</span>}
      </span>
    ),
    feedback: activeError && (
      <div className="ws-exact-error ws-number-correction">
        <p id={errorId} role="alert">
          {t(correction, {
            min: display(bounds.min),
            max: type === 'count' ? format.number(bounds.max) : display(bounds.max),
            current: valueLabel,
          })}
        </p>
        <RevertEntry id={id} inputId={`${id}-input`} value={valueLabel} onRevert={cancel} />
      </div>
    ),
  }
}
