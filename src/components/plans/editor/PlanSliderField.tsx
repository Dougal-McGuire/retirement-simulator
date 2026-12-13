'use client'

import type { ComponentProps } from 'react'
import { useTranslations } from 'next-intl'
import { RotateCcw } from 'lucide-react'
import { WizardSliderField } from '@/components/forms/fields/WizardSliderField'
import { revealFocusedField } from '@/components/workspace/edit/focusField'
import { useDraftChanges } from '@/components/workspace/useDraftChanges'
import { useDraftReview } from '@/components/workspace/DraftReviewProvider'
import { useTakeBackChange } from '@/components/workspace/useTakeBackChange'
import type { FieldChange } from '@/lib/simulation/draftChanges'
import { useSliderEntry } from './useSliderEntry'
import { useAssumptionValueFormatter } from '../useAssumptionFormat'

/** Slider labels use at most two decimal places. Avoid exposing values
 * such as 7.000000000000001 on the thumb when converting 0.07. */
export function sliderPercent(rate: number) {
  return Math.round(rate * 10_000) / 100
}

type SliderProps = Omit<ComponentProps<typeof WizardSliderField>, 'id' | 'reference' | 'entry'> & {
  markInvalid?: (field: string, invalid: boolean) => void
  range?: { entryBounds: { min: number; max: number }; accept: (n: number) => number }
  field:
    | 'retirementAge'
    | 'averageROI'
    | 'roiVolatility'
    | 'averageInflation'
    | 'equityAllocationStart'
    | 'equityAllocationEnd'
    | 'equityFundExemption'
    | 'inflationVolatility'
    | 'dsWithdrawalRate'
    | 'dsCeilingRate'
    | 'dsFloorRate'
}

/** The reset button goes away with the change. Keep the keyboard on this slider. */
function focusThumb(button: HTMLButtonElement) {
  const id = button.getAttribute('aria-controls')
  const thumb = id && document.getElementById(id)?.querySelector<HTMLElement>('[role="slider"]')
  const focused = document.activeElement
  requestAnimationFrame(() => {
    if (document.activeElement !== focused && document.activeElement !== document.body) return
    if (!thumb || !thumb.isConnected) return
    thumb.focus({ preventScroll: true })
    const body = thumb.closest<HTMLElement>('.ws-panel-body')
    if (body) revealFocusedField(body)
  })
}

function RestoreValue({ id, label, change }: { id: string; label: string; change: FieldChange }) {
  const t = useTranslations('workspace.changes')
  const format = useAssumptionValueFormatter()
  const value = format(change.from, change.kind)
  const review = useDraftReview()
  const takeBack = useTakeBackChange(review, focusThumb)
  const action = t('restoreSlider', { label, value })
  return (
    <button
      type="button"
      className="ws-slider-restore"
      data-testid={`${id}-restore`}
      aria-label={action}
      aria-controls={id}
      title={action}
      onMouseDown={review.keepAmountFocus}
      onClick={(event) => takeBack(event.currentTarget, change)}
    >
      <RotateCcw size={14} aria-hidden="true" />
      <span id={`${id}-saved-text`}>
        <span className="ws-slider-prefix">{t('savedSlider')} </span>
        {value}
      </span>
    </button>
  )
}

/** Only an active plan has a saved value. Setup uses the plain slider. */
export function PlanSliderField({ field, range, markInvalid, ...props }: SliderProps) {
  // The withdrawal controls keep their existing deep links.
  const id = field.startsWith('ds') ? `planner-${field}` : `editor-${field}`
  const entry = useSliderEntry({
    ...props,
    id,
    type: field === 'retirementAge' ? 'age' : 'percent',
    bounds: range?.entryBounds ?? props,
    markInvalid,
  })
  // A date change can leave an unavailable age under the thumb. Snap a
  // drag or step into range, but allow Escape to restore the previous age.
  const slider = {
    id,
    entry,
    ...props,
    onValueChange: (n: number) => props.onValueChange(range?.accept(n) ?? n),
  }
  const change = useDraftChanges().find(
    (item): item is FieldChange => item.type === 'field' && item.key === field
  )
  if (props.disabled || !change || typeof change.from !== 'number')
    return <WizardSliderField {...slider} />
  const saved = change.kind === 'rate' ? change.from * 100 : change.from
  const { min, max, label } = props
  // The working dates can move the lower or upper limit past the saved
  // retirement age. In that case Review explains which dates also need to change.
  const fraction = (saved - min) / (max - min)
  return (
    <WizardSliderField
      {...slider}
      reference={{
        marker: fraction >= 0 && fraction <= 1 && (
          <span className="ws-slider-reference" aria-hidden="true">
            <span data-testid={`${id}-saved`} style={{ left: `${fraction * 100}%` }} />
          </span>
        ),
        descriptionId: `${id}-saved-text`,
        control: <RestoreValue id={id} label={label} change={change} />,
      }}
    />
  )
}
