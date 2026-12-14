'use client'

import { CalendarDays, ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { yearForAge } from '@/lib/simulation/cashFlows'

interface RetirementYearProps {
  id: string
  currentAge: number
  age: number
  bounds: { min: number; max: number }
  disabled: boolean
  onChange: (age: number) => void
}

/** Use the same feasible ages as the exact entry. When another field has
 * moved the plan past this age, show it until the reader chooses a new one. */
export function RetirementYear({
  id,
  currentAge,
  age,
  bounds: { min, max },
  disabled,
  onChange,
}: RetirementYearProps) {
  const t = useTranslations('workspace')
  const year = yearForAge(age, currentAge)
  const ages = Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i)
  const available = age >= min && age <= max
  return (
    <span className="retirement-year">
      <CalendarDays size={16} aria-hidden="true" />
      <span aria-hidden="true">{available ? year : t('timing.chooseYear')}</span>
      <ChevronDown size={14} aria-hidden="true" />
      <select
        value={year}
        disabled={disabled}
        aria-label={t('timing.retirementYear')}
        data-testid={`${id}-year`}
        onChange={(event) => onChange(age + (Number(event.currentTarget.value) - year))}
      >
        {!available && (
          <option value={year} disabled>
            {t('timing.chooseYear')}
          </option>
        )}
        {ages.map((n) => {
          const y = yearForAge(n, currentAge)
          return (
            <option key={n} value={y}>
              {y} · {t('year.age', { age: n })}
            </option>
          )
        })}
      </select>
    </span>
  )
}
