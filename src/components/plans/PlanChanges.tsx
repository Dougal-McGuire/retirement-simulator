'use client'

import { ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import { draftChangesFor } from '@/components/workspace/useDraftChanges'
import { useReviewRow } from '@/components/workspace/useReviewRow'
import './scenario-plan.css'

function PlanValues({ label, lines }: { label: string; lines: string[] }) {
  return (
    <span className="proposal-values">
      <span className="sr-only">{label}</span>
      {lines.map((line, index) => (
        <span key={index}>{line}</span>
      ))}
    </span>
  )
}

/** Read the same fields, amounts and flow terms before updating or making a copy. */
export function PlanChanges({
  saved,
  proposal,
  variant = 'copy',
}: {
  saved: SimulationParams
  proposal: SimulationParams
  variant?: 'copy' | 'setup' | 'firstRun'
}) {
  const review = useTranslations('workspace.review')
  const t = useTranslations('plans.dialogs.scenario')
  const setup = useTranslations('setup.finish')
  const before = variant === 'firstRun' ? setup('example') : review('saved')
  const after = variant === 'copy' ? t('newPlan') : review('draft')
  const changes = draftChangesFor(saved, proposal)
  const describe = useReviewRow(saved, proposal, true)
  if (!changes.length) return <p className="proposal-empty">{t('noChanges')}</p>
  return (
    <>
      <div className="proposal-head" aria-hidden="true">
        <span>{review('field')}</span>
        <span>{before}</span>
        <span>{after}</span>
      </div>
      <ul
        data-testid={variant === 'copy' ? 'scenario-plan-changes' : 'setup-change-list'}
        className="proposal-rows"
      >
        {changes.map((change) => {
          const row = describe(change)
          return (
            <li key={change.id}>
              <span className="proposal-field">
                {row.name}
                {row.detail && <small>{row.detail}</small>}
              </span>
              <PlanValues label={before} lines={row.saved} />
              <ArrowRight size={15} aria-hidden="true" />
              <PlanValues label={after} lines={row.draft} />
            </li>
          )
        })}
      </ul>
    </>
  )
}
