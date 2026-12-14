'use client'

import { ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import { ageOption, CalendarYear } from '../YearStepper'
import { retirementSliderRange } from '@/lib/validation/fieldValidation'

export function TrialAge({
  base,
  age,
  onChange,
}: {
  base: SimulationParams
  age: number
  onChange: (value: number) => void
}) {
  const t = useTranslations('workspace.levers.combine')
  const tf = useTranslations('workspace.levers')
  const year = useTranslations('workspace.year')
  const { min, max } = retirementSliderRange(base).entryBounds
  const options = Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i)
  const hint =
    age === base.retirementAge
      ? t('unchanged', { age })
      : tf('agePreview', { before: base.retirementAge, after: age })
  return (
    <span className="ws-combine-preview">
      <span className="ws-trial-year">
        <span id="preview-laterRetirement">{hint}</span>
        <CalendarYear age={age} currentAge={base.currentAge} />
      </span>
      <ChevronDown size={16} aria-hidden="true" />
      <select
        value={age}
        aria-label={t('retirementAge')}
        aria-describedby="preview-laterRetirement"
        data-testid="trial-retirement-age"
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      >
        {options.map((value) => (
          <option key={value} value={value}>
            {ageOption(
              value === base.retirementAge
                ? t('unchanged', { age: value })
                : year('age', { age: value }),
              value,
              base.currentAge
            )}
          </option>
        ))}
      </select>
    </span>
  )
}
