'use client'

import { Minus, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { InfoTip } from '@/components/ui/info-tip'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'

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
  /** Optional typed value in the editor. */
  entry?: { input: ReactNode; feedback: ReactNode }
  /** A saved position, its text equivalent and the control for returning to it. */
  reference?: { marker: ReactNode; descriptionId: string; control: ReactNode }
  className?: string
}

/**
 * Slider field used by the setup wizard: label with a value chip,
 * a framed slider with min/max bounds, an ⓘ for its help and an optional meta row.
 */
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
  entry,
  reference,
  className,
}: WizardSliderFieldProps) {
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
            htmlFor={entry ? `${id}-input` : id}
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
              onClick={() => onValueChange(Math.max(min, value - step))}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            {entry?.input ?? (
              <output htmlFor={id} aria-live="polite">
                {valueLabel}
              </output>
            )}
            <button
              type="button"
              aria-label={stepControls.increase}
              data-testid={`${id}-increase`}
              disabled={disabled || value >= max}
              onClick={() => onValueChange(Math.min(max, value + step))}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          (entry?.input ?? (
            <output
              htmlFor={id}
              aria-live="off"
              className="rounded-sm border border-border bg-secondary px-2.5 py-0.5 text-xs font-bold tabular-nums text-secondary-foreground shadow-sm"
            >
              {valueLabel}
            </output>
          ))
        )}
        {entry?.feedback}
      </div>
      <div className="rounded-sm border border-border bg-field px-4 pb-3 pt-5 shadow-sm">
        <Slider
          id={id}
          value={[value]}
          onValueChange={([next]) => onValueChange(next)}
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
            [helpId, reference?.descriptionId].filter(Boolean).join(' ') || undefined
          }
          marker={reference?.marker}
          aria-valuetext={valueLabel}
        />
        <div className="ws-slider-bounds mt-2.5 flex items-center justify-between text-[0.65rem] font-medium tabular-nums text-muted-foreground">
          <span>{minLabel}</span>
          {reference?.control}
          <span>{maxLabel}</span>
        </div>
      </div>
      {meta}
    </div>
  )
}
