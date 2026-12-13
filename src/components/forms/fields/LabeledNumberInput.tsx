'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { InfoTip } from '@/components/ui/info-tip'
import { AlertTriangle, AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { evaluateNumericDraft, type RangeIssue } from '@/lib/validation/fieldValidation'
import { wholeNumberField } from './wholeNumberField'
import { parseWholeNumber } from '@/lib/utils/wholeNumber'
import { parsePercentInput } from '@/lib/utils/numberFormat'
import { useAssumptionIssue } from './AssumptionIssues'
import { ChangeSignButton } from './ChangeSignButton'
import { RevertEntry } from './RevertEntry'
import { useGroupedNumber } from './useGroupedNumber'

export interface ValidationRule {
  min?: number
  max?: number
  typicalMin?: number
  typicalMax?: number
  warningMessage?: string
  errorMessage?: string
}

interface LabeledNumberInputProps {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  className?: string
  /**
   * Explanation of the field. Always folded into the ⓘ next to the label and
   * kept visually hidden for `aria-describedby`: every field in the app
   * explains itself the same way, so the form stays quiet without losing the
   * words for assistive technology.
   */
  helpText?: string
  /** A text readout follows valid entries and is read with the field.
   * Custom content can supply its own markup and accessible description. */
  meta?: ReactNode
  tooltip?: string
  /** Accessible label for the tooltip trigger (defaults to the field label). */
  tooltipAriaLabel?: string
  /** Short unit adornment rendered inside the input, e.g. "€" or "%/yr". */
  unit?: string
  /**
   * Show locale-aware thousands grouping while typing (630.000 / 630,000).
   * The value handed to `onChange` stays a plain number.
   */
  groupThousands?: boolean
  /** Grouped currency fields can opt into cents. */
  groupFractionDigits?: 0 | 2
  /** Whole years only, including when a user pastes a decimal. */
  integer?: boolean
  /** Accept a signed percentage with a decimal comma or point and an optional % sign. */
  decimalPercent?: boolean
  validation?: ValidationRule
  formatValue?: (value: number) => string
  /**
   * Message shown when the typed number falls outside `min`/`max`. Supply an
   * already-translated string — the fallback below is a developer safety net,
   * not user-facing copy.
   */
  rangeMessage?: string
  /** Message for text that is not a number at all. Falls back to `rangeMessage`. */
  invalidMessage?: string
  /**
   * Called whenever the field starts or stops refusing what the user typed, so
   * a parent can grey out the chips it derives from this value.
   */
  onInvalidChange?: (invalid: boolean) => void
  /** Greys the field out and stops editing (e.g. an input the active market model ignores). */
  disabled?: boolean
}

type ValidationState = 'error' | 'warning' | 'neutral'

function resolveValidation(
  value: number,
  validation?: ValidationRule
): { state: ValidationState; message: string } {
  if (!validation) return { state: 'neutral', message: '' }

  if (validation.min !== undefined && value < validation.min) {
    return {
      state: 'error',
      message: validation.errorMessage || `Value must be at least ${validation.min}`,
    }
  }
  if (validation.max !== undefined && value > validation.max) {
    return {
      state: 'error',
      message: validation.errorMessage || `Value must be at most ${validation.max}`,
    }
  }
  if (validation.typicalMin !== undefined && value < validation.typicalMin) {
    return {
      state: 'warning',
      message:
        validation.warningMessage ||
        `Unusual: typical range is ${validation.typicalMin} - ${validation.typicalMax ?? '∞'}`,
    }
  }
  if (validation.typicalMax !== undefined && value > validation.typicalMax) {
    return {
      state: 'warning',
      message:
        validation.warningMessage ||
        `Unusual: typical range is ${validation.typicalMin ?? 0} - ${validation.typicalMax}`,
    }
  }
  return { state: 'neutral', message: '' }
}

export function LabeledNumberInput({
  id,
  label,
  value,
  onChange,
  min,
  max,
  className,
  helpText,
  meta,
  tooltip,
  tooltipAriaLabel,
  unit,
  groupThousands = false,
  groupFractionDigits = 0,
  integer = false,
  decimalPercent = false,
  validation,
  formatValue,
  rangeMessage,
  invalidMessage,
  onInvalidChange,
  disabled = false,
}: LabeledNumberInputProps) {
  const [touched, setTouched] = useState(false)
  const [draftValue, setDraftValue] = useState(() => String(value))
  const [isEditing, setIsEditing] = useState(false)
  // Use one snapshot for the whole edit. The original handler also knows
  // the linked values, e.g. the opening gain before the assets passed 0.
  const edit = useRef<{ start: number; text: string; apply: (next: number) => void } | null>(null)
  /**
   * Set once an entry has been *refused*. While it is set the rejected text
   * stays in the box — silently replacing it with the clamped value was the
   * whole bug: the field said 100, the plan meant something else, and the
   * derived chips next to it went quietly stale.
   */
  const [rangeIssue, setRangeIssue] = useState<RangeIssue | null>(null)
  const grouped = useGroupedNumber(groupFractionDigits)

  const bounds = useMemo(() => ({ min, max, integer }), [min, max, integer])
  const restValue = decimalPercent
    ? Number.isFinite(value)
      ? value.toLocaleString(grouped.locale, { useGrouping: false, maximumFractionDigits: 12 })
      : ''
    : groupThousands
      ? grouped.format(value)
      : String(value)
  const displayValue = isEditing || rangeIssue !== null ? draftValue : restValue

  // The latest callback, for handlers and the unmount cleanup; updated after
  // commit rather than during render.
  const notifyInvalid = useRef(onInvalidChange)
  useEffect(() => {
    notifyInvalid.current = onInvalidChange
  }, [onInvalidChange])

  // Mirrored in a ref so the parent notification happens in the event handler
  // rather than inside a state updater, which React may replay during render.
  const rangeIssueRef = useRef<RangeIssue | null>(null)
  const applyIssue = (next: RangeIssue | null) => {
    if (rangeIssueRef.current === next) return
    rangeIssueRef.current = next
    setRangeIssue(next)
    notifyInvalid.current?.(next !== null)
  }

  // A value that changed from somewhere else (reset, plan switch, a preset)
  // supersedes whatever was refused here, so the field stops complaining.
  const lastExternalValue = useRef(value)
  useEffect(() => {
    if (Object.is(lastExternalValue.current, value)) return
    lastExternalValue.current = value
    if (isEditing) return
    if (rangeIssueRef.current === null) return
    rangeIssueRef.current = null
    setRangeIssue(null)
    notifyInvalid.current?.(false)
  }, [value, isEditing])

  // Disabling a field (e.g. setting assets to 0) clears any refused entry so
  // the parent does not keep derived controls locked out while the field is
  // non-interactive.
  useEffect(() => {
    if (!disabled) return
    edit.current = null
    setIsEditing(false)
    if (rangeIssueRef.current === null) return
    rangeIssueRef.current = null
    setRangeIssue(null)
    notifyInvalid.current?.(false)
  }, [disabled])

  // Unmounting with an unresolved error would otherwise leave the parent
  // greying out chips forever (the plan editor tab remounts on every visit).
  useEffect(() => {
    return () => {
      if (rangeIssueRef.current !== null) notifyInvalid.current?.(false)
    }
  }, [])

  const { state: typicalState, message: typicalMessage } = useMemo(
    () => resolveValidation(value, validation),
    [value, validation]
  )

  const rangeText = (() => {
    if (rangeIssue === null) return ''
    if (rangeIssue === 'invalid') {
      return invalidMessage ?? rangeMessage ?? validation?.errorMessage ?? 'Enter a number.'
    }
    if (rangeMessage) return rangeMessage
    if (validation?.errorMessage) return validation.errorMessage
    if (min !== undefined && max !== undefined) return `Enter a value between ${min} and ${max}.`
    if (rangeIssue === 'below') return `Value must be at least ${min}`
    return `Value must be at most ${max}`
  })()

  // Reward early, punish late: the typical-range warning waits for the first
  // blur, while a refused entry always explains itself immediately.
  const showTypical = touched && typicalState !== 'neutral' && rangeIssue === null
  const validationState: ValidationState =
    rangeIssue !== null ? 'error' : showTypical ? typicalState : 'neutral'
  const validationMessage = rangeIssue !== null ? rangeText : showTypical ? typicalMessage : ''
  const showValidation = validationState !== 'neutral'

  /** Commits when the text is usable, refuses (and keeps it) when it is not. */
  const evaluate = (raw: string) =>
    evaluateNumericDraft(
      raw,
      bounds,
      decimalPercent
        ? parsePercentInput
        : groupThousands
          ? grouped.parse
          : integer
            ? parseWholeNumber
            : undefined
    )

  const handleDraft = (raw: string) => {
    setDraftValue(raw)
    const { issue, value: parsed } = evaluate(raw)
    const source = (edit.current ??= { start: value, text: restValue, apply: onChange })
    // 99 is a valid prefix of 990. Never let a refused number or an
    // incomplete entry leave that prefix in the working copy.
    const next = parsed ?? source.start
    if (!Object.is(next, value)) source.apply(next)
    if (parsed !== null) applyIssue(null)
    else if (issue !== null && rangeIssue !== null) applyIssue(issue)
  }

  const cancel = () => {
    const source = edit.current
    edit.current = null
    if (source && !Object.is(source.start, value)) source.apply(source.start)
    setDraftValue(source?.text ?? restValue)
    applyIssue(null)
  }

  useAssumptionIssue(id, rangeIssue !== null, cancel)

  const finish = () => {
    setTouched(true)
    if (!edit.current) return rangeIssueRef.current === null
    const { issue } = evaluate(draftValue)
    applyIssue(issue)
    if (issue !== null) return false
    edit.current = null
    setDraftValue(restValue)
    return true
  }

  const handleBlur = () => {
    finish()
    edit.current = null
    setIsEditing(false)
  }

  const showNote =
    typeof meta === 'string' && !rangeIssue && (!isEditing || evaluate(displayValue).value !== null)
  const descriptionIds: string[] = []
  if (showNote) descriptionIds.push(`${id}-note`)
  if (decimalPercent && unit) descriptionIds.push(`${id}-unit`)
  if (helpText) {
    descriptionIds.push(`${id}-help`)
  }
  if (showValidation) {
    descriptionIds.push(`${id}-validation-message`)
  }
  const describedBy = descriptionIds.length > 0 ? descriptionIds.join(' ') : undefined
  const foldedHelp = Boolean(helpText)
  const previous = restValue ? [restValue, unit].filter(Boolean).join(' ') : ''
  const year = integer
    ? wholeNumberField({ raw: displayValue, current: value, min, max, onEdit: handleDraft })
    : undefined
  const signed = decimalPercent && min !== undefined && min < 0

  return (
    <div
      className={cn('space-y-2', disabled && 'opacity-55')}
      aria-disabled={disabled || undefined}
    >
      <div className="ws-number-caption flex items-center gap-1.5">
        <Label htmlFor={id} className="text-xs font-semibold   text-ink">
          {label}
        </Label>
        {(tooltip || foldedHelp) && (
          <InfoTip
            label={label}
            ariaLabel={tooltipAriaLabel}
            iconClassName="text-muted-foreground/70"
            content={
              <>
                {tooltip && <p>{tooltip}</p>}
                {foldedHelp && (
                  <p className={cn(tooltip && 'mt-1.5 text-muted-foreground')}>{helpText}</p>
                )}
              </>
            }
          />
        )}
      </div>
      <div className={cn('ws-number-control relative', signed && 'signed-number')}>
        {signed && (
          <ChangeSignButton id={id} label={label} disabled={disabled} onEdit={handleDraft} />
        )}
        <Input
          id={id}
          ref={groupThousands ? grouped.inputRef : undefined}
          type={groupThousands || decimalPercent || integer ? 'text' : 'number'}
          disabled={disabled}
          inputMode={
            (groupThousands && groupFractionDigits === 0) || integer ? 'numeric' : 'decimal'
          }
          {...year}
          autoComplete="off"
          value={displayValue}
          onFocus={() => {
            setDraftValue(rangeIssue !== null ? draftValue : restValue)
            setIsEditing(true)
          }}
          onChange={(event) =>
            handleDraft(groupThousands ? grouped.handleChange(event).display : event.target.value)
          }
          onBlur={handleBlur}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            year?.onKeyDown(e)
            if (e.defaultPrevented) return
            if (e.key === 'Escape' && (edit.current || rangeIssue)) {
              e.preventDefault()
              e.stopPropagation()
              cancel()
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (finish()) e.currentTarget.blur()
            } else if (
              (e.ctrlKey || e.metaKey) &&
              e.key.toLowerCase() === 's' &&
              !e.shiftKey &&
              !e.altKey
            ) {
              if (!finish()) e.preventDefault()
            }
          }}
          aria-describedby={describedBy}
          data-accepted-value={rangeIssue ? previous : undefined}
          aria-invalid={showValidation && validationState === 'error' ? true : undefined}
          className={cn(
            'rounded-sm h-10 border text-sm font-normal tabular-nums',
            unit && (unit.length > 2 ? 'pr-16' : 'pr-10'),
            showValidation && validationState === 'error' && 'border-danger',
            showValidation && validationState === 'warning' && 'border-viz-orange',
            className
          )}
        />
        {unit && (
          <span
            id={decimalPercent ? `${id}-unit` : undefined}
            aria-hidden={!decimalPercent || undefined}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground"
          >
            {unit}
          </span>
        )}
      </div>

      {/* Validation message */}
      {rangeIssue ? (
        <div className="ws-number-correction">
          <p id={`${id}-validation-message`} data-testid={`${id}-validation-message`} role="alert">
            <strong className="ws-correction-label" aria-hidden="true">
              {label}{' '}
            </strong>
            {validationMessage}
          </p>
          <RevertEntry
            id={id}
            showValue={Boolean(previous) && (integer || previous.length <= 14)}
            value={previous}
            onRevert={cancel}
          />
        </div>
      ) : (
        showValidation && (
          <div
            id={`${id}-validation-message`}
            data-testid={`${id}-validation-message`}
            role={validationState === 'error' ? 'alert' : 'status'}
            className={cn(
              'rounded-sm flex items-start gap-2 border px-3 py-2 text-xs font-medium leading-relaxed',
              validationState === 'error' && 'border-danger/60 bg-danger/10 text-danger',
              validationState === 'warning' && 'border-viz-orange/60 bg-viz-orange/10 text-ink'
            )}
          >
            <span className="mt-0.5 flex-shrink-0">
              {validationState === 'error' ? (
                <AlertCircle className="h-3.5 w-3.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 text-viz-orange" />
              )}
            </span>
            <span className="flex-1">
              {validationMessage}
              {rangeIssue === null &&
                formatValue &&
                validation &&
                validation.typicalMin !== undefined &&
                validation.typicalMax !== undefined && (
                  <span className="mt-0.5 block text-muted-foreground">
                    {formatValue(validation.typicalMin)} – {formatValue(validation.typicalMax)}
                  </span>
                )}
            </span>
          </div>
        )
      )}

      {typeof meta === 'string'
        ? showNote && (
            <p
              id={`${id}-note`}
              className="text-xs leading-relaxed text-muted-foreground tabular-nums"
            >
              {meta}
            </p>
          )
        : meta}

      {/* The help text, read out with the field; shown in the ⓘ above. */}
      {helpText && (
        <p id={`${id}-help`} className="sr-only">
          {helpText}
        </p>
      )}
    </div>
  )
}

/** Edit a rate stored as a fraction. The bounds and warnings are in percent.
 * Use the exact opening rate on Escape, including any imported precision.
 * Percentage-point fields such as capital gains tax need no scaling. */
export function LabeledRateInput({
  value,
  onChange,
  ...props
}: Omit<
  LabeledNumberInputProps,
  'decimalPercent' | 'groupThousands' | 'groupFractionDigits' | 'integer'
>) {
  const opening = Number((value * 100).toFixed(12))
  return (
    <LabeledNumberInput
      {...props}
      decimalPercent
      value={opening}
      onChange={(next) => onChange(next === opening ? value : next / 100)}
    />
  )
}
