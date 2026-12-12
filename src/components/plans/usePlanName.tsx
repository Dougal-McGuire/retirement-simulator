'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'
import type { Plan } from '@/types'
import { planDisplayName } from '@/lib/plans/planName'
import { uniquePlanName } from '@/lib/stores/plans'
import { usePlans } from '@/lib/stores/simulationStore'
import './plan-name-preview.css'

/** Leave the input and caret alone while showing the exact name a save will use. */
export function usePlanName(value: string, editing?: Plan) {
  const plans = usePlans()
  const t = useTranslations('plans')
  const id = useId()
  const trimmed = value.trim()
  const unchanged = editing && trimmed === planDisplayName(editing, t)
  const name = !trimmed || unchanged ? trimmed : uniquePlanName(trimmed, plans, editing?.id)
  const conflict = trimmed !== name
  return {
    name,
    describedBy: conflict ? id : undefined,
    notice: conflict ? (
      <span className="plan-name-preview" id={id} role="status" data-testid="plan-name-preview">
        {t('nameTaken')} <strong>{name}</strong>
      </span>
    ) : null,
  }
}
