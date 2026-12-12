'use client'

import { useTranslations } from 'next-intl'
import { ArrowRight } from 'lucide-react'
import type { SimulationParams } from '@/types'
import { planTiming } from '@/lib/insights/planTiming'
import './plan-timeline.css'

interface PlanTimelineProps {
  params: SimulationParams
  stale: boolean
  onEditPension: (id: string) => void
  setup?: boolean
}

/** The first two ranges cover the whole plan. The third is a part of
 * retirement, not an extra phase after the final age. */
export function PlanTimeline({ params, stale, onEditPension, setup }: PlanTimelineProps) {
  const t = useTranslations('workspace.timing')
  const { work, retirement, bridge, pension, status } = planTiming(params)
  const years = (count: number) => t('years', { count })
  const range = ({ first, last }: typeof work) =>
    first === last ? t('singleAge', { age: first }) : t('range', { first, last })
  const gap = pension && status !== 'ended'
  const columns = [
    { key: 'work', label: t('workingYears'), value: years(work.years), detail: range(work) },
    {
      key: 'retirement',
      label: t('retirementYears'),
      value: years(retirement.years),
      detail: t('inclusive', { first: retirement.first, last: retirement.last }),
    },
    {
      key: 'bridge',
      label: gap ? t('pensionGap') : t('pension'),
      value: gap
        ? years(bridge?.years ?? 0)
        : status === 'off'
          ? t('off')
          : status === 'ended'
            ? t('ended')
            : t('none'),
      detail: gap
        ? bridge
          ? range(bridge)
          : t('fromAge', { age: pension.age })
        : pension?.end !== undefined
          ? t('untilAge', { age: pension.end })
          : '–',
    },
  ]

  return (
    <div
      className="plan-timeline"
      data-stale={stale || undefined}
      data-testid={setup ? 'wizard-timeline-chip' : 'plan-timeline'}
    >
      <dl>
        {columns.map(({ key, label, value, detail }) => (
          <div
            key={key}
            data-testid={`timing-${key}`}
            data-inactive={(key === 'bridge' && !gap) || undefined}
          >
            <dt>{label}</dt>
            <dd>{stale ? '—' : value}</dd>
            <dd>{stale ? '—' : detail}</dd>
          </div>
        ))}
      </dl>
      {!stale && pension && (pension.custom || status === 'later') && (
        <div className="plan-timing-note">
          <span>
            {status === 'later'
              ? t('afterPlan', { age: pension.age })
              : pension.age !== params.legalRetirementAge
                ? t('override', { age: pension.age, defaultAge: params.legalRetirementAge })
                : t('ownStart', { age: pension.age })}
          </span>
          {pension.custom && (
            <button
              type="button"
              data-testid="timing-pension-item"
              onClick={() => onEditPension(pension.id)}
            >
              {t('editStart')}
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
