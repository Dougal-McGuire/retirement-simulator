'use client'

import { ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'

const reductions = Array.from({ length: 100 }, (_, i) => i + 1)

export function TrialReduction({
  percent,
  text,
  onChange,
}: {
  percent: number
  text: string
  onChange: (value: number) => void
}) {
  const t = useTranslations('workspace.levers.expenses')
  return (
    <span className="ws-combine-preview">
      <span id="preview-lowerSpending">{text}</span>
      <ChevronDown size={16} aria-hidden="true" />
      <select
        value={percent}
        data-testid="trial-spending-cut"
        aria-label={t('cut')}
        aria-describedby="preview-lowerSpending"
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      >
        {reductions.map((value) => (
          <option key={value} value={value}>
            {t('option', { percent: value })}
          </option>
        ))}
      </select>
    </span>
  )
}
