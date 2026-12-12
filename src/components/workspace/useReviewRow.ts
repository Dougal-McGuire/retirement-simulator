'use client'

import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import type { DraftChange } from '@/lib/simulation/draftChanges'
import { useSettingValues } from './useSettingValues'

type ReviewRow = {
  name: string
  detail?: string
  saved: string[]
  draft: string[]
}

/** Draft review and the new-plan preview describe the same rows, in the same order. */
export function useReviewRow(
  saved: SimulationParams,
  draft: SimulationParams,
  fullSwitchLabels = false
) {
  const values = useSettingValues()
  const t = useTranslations('workspace.review')
  const terse = useTranslations('parameterControls.toggle')
  const full = useTranslations('plans.comparison.flowSwitch')
  const toggle = fullSwitchLabels ? full : terse
  const original = new Map(saved.cashFlows.map((item) => [item.id, item]))
  const current = new Map(draft.cashFlows.map((item) => [item.id, item]))
  return (change: DraftChange): ReviewRow => {
    if (change.type === 'field') {
      return {
        name: values.fieldLabel(change),
        saved: [values.field(change, change.from)],
        draft: [values.field(change, change.to)],
      }
    }
    const from = original.get(change.flow.id)
    const name = values.name(from ?? change.flow)
    if (change.type === 'flowSwitch')
      return { name, detail: t('status'), saved: [toggle(change.from)], draft: [toggle(change.to)] }
    const to = current.get(change.flow.id)
    const detail =
      change.type === 'flowAdded'
        ? t('added')
        : change.type === 'flowRemoved'
          ? t('removed')
          : t(change.type === 'flowTerms' && change.amount ? 'amount' : 'terms')
    // Switch changes have their own row and can be taken back independently.
    const terms = change.type === 'flowTerms'
    return {
      name,
      detail,
      saved: values.flow(from, to, saved, !terms),
      draft: values.flow(to, from, draft, !terms),
    }
  }
}
