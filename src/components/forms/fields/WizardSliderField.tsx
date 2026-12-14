'use client'

import { Minus, Plus } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { InfoTip } from '@/components/ui/info-tip'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import type { SliderEntryKind } from '@/lib/validation/fieldValidation'
import { RetirementYear } from './RetirementYear'
import { useSliderEntry } from './useSliderEntry'

interface WizardSliderFieldProps {
  id: string
  label: string
  value: number
  onValueChange: (value: number) => void
  min: number
  max: number
  step: number
  /** Formatted display of the current value, e.g. "7.0%" or "Age 63". */
  valueLabel: string
  /** Formatted display of the slider bounds. */
  minLabel: string
  maxLabel: string
  /** Explanation of the field, always in the ⓘ next to the label (and read out with the slider). */
  helpText?: string
  /** Optional derived context rendered below the help text (e.g. a timeline summary). */
  meta?: ReactNode
  /** Greys the control out and stops interaction (e.g. an input the active market model ignores). */
  disabled?: boolean
  /** For values that benefit from exact one-step changes on a touch screen. */
  stepControls?: { decrease: string; increase: string }
  kind: SliderEntryKind
  currentAge?: number
  /** Additional visible context to announce with the thumb and typed entry. */
  detailId?: string
  markInvalid?: (field: string, invalid: boolean) => void
  /** Age limits can change around a previously selected year. */
  range?: { entryBounds: { min: number; max: number }; accept: (n: number) => number }
  /** A saved position, its text equivalent and the control for returning to it. */
  reference?: { marker: ReactNode; descriptionId: string; control: ReactNode }
  className?: string
}

/** Setup and the editor share the same exact value, step and drag behaviour. */
export function WizardSliderField({
  id,
  label,
  value,
  onValueChange,
  min,
  max,
  step,
  valueLabel,
  minLabel,
  maxLabel,
  helpText,
  meta,
  disabled = false,
  stepControls,
  kind,
  currentAge,
  detailId,
  markInvalid,
  range,
  reference,
  className,
}: WizardSliderFieldProps) {
  const entry = useSliderEntry({
    id,
    label,
    type: kind,
    detailId,
    value,
    valueLabel,
    onValueChange,
    bounds: range?.entryBounds ?? { min, max },
    disabled,
    helpText,
    markInvalid,
  })
  // Snap the thumb and buttons to a feasible age, but allow Escape in
  // the input to restore the value from before the edit.
  const move = (next: number) => onValueChange(range?.accept(next) ?? next)
  const stepBy = (ticks: number) => {
    const next = Math.round((value + step * ticks) * 100) / 100
    move(Math.min(max, Math.max(min, next)))
  }
  // Radix rounds a keyboard step onto the drag scale. Between ticks this
  // would turn 2.51 → 2.6 → 2.5. Keep the same increment as the buttons.
  function onStepKey(event: KeyboardEvent<HTMLSpanElement>) {
    if (disabled || Math.round((value - min) * 100) % Math.round(step * 100) === 0) return
    const { key } = event
    const up = key === 'ArrowUp' || key === 'ArrowRight' || key === 'PageUp'
    if (!up && key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'PageDown') return
    event.preventDefault()
    const ticks = event.shiftKey || key.startsWith('Page') ? 10 : 1
    stepBy(up ? ticks : -ticks)
  }
  // The thumb can still represent an old choice. The labels describe
  // what can actually be chosen, including an empty or single-year span.
  const showBounds = !range || range.entryBounds.min < range.entryBounds.max
  const helpId = helpText ? `${id}-help` : undefined
  return (
    <div
      className={cn('space-y-2', disabled && 'opacity-55', className)}
      aria-disabled={disabled || undefined}
    >
      <div className="ws-slider-heading flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <Label
            id={`${id}-label`}
            htmlFor={`${id}-input`}
            className="text-[0.68rem] font-semibold   text-ink"
          >
            {label}
          </Label>
          {helpText && <InfoTip content={helpText} label={label} descriptionId={helpId} />}
        </span>
        {stepControls ? (
          <div className="ws-slider-steps">
            <button
              type="button"
              aria-label={stepControls.decrease}
              data-testid={`${id}-decrease`}
              disabled={disabled || value <= min}
              onClick={() => stepBy(-1)}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            {entry.input}
            <button
              type="button"
              aria-label={stepControls.increase}
              data-testid={`${id}-increase`}
              disabled={disabled || value >= max}
              onClick={() => stepBy(1)}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          entry.input
        )}
        {entry.feedback}
      </div>
      <div className="rounded-sm border border-border bg-field px-4 pb-3 pt-5 shadow-sm">
        <Slider
          id={id}
          value={[value]}
          onValueChange={([next]) => move(next)}
          onKeyDown={onStepKey}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          className={cn('w-full', disabled && 'cursor-not-allowed')}
          // The thumb is the element with `role="slider"`, so it is named from
          // the visible label rather than repeating the string, and reads its
          // value out formatted ("€3,200") instead of as a raw number.
          aria-labelledby={`${id}-label`}
          aria-describedby={
            [helpId, detailId, reference?.descriptionId].filter(Boolean).join(' ') || undefined
          }
          marker={reference?.marker}
          aria-valuetext={valueLabel}
        />
        <div className="ws-slider-bounds mt-2.5 flex items-center justify-between text-[0.65rem] font-medium tabular-nums text-muted-foreground">
          <span>{showBounds && minLabel}</span>
          {kind === 'age' && currentAge !== undefined && range && (
            <RetirementYear
              id={id}
              age={value}
              currentAge={currentAge}
              bounds={range.entryBounds}
              disabled={disabled}
              onChange={move}
            />
          )}
          {reference?.control}
          <span>{showBounds && maxLabel}</span>
        </div>
      </div>
      {meta}
    </div>
  )
}
