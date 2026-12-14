'use client'

import { ArrowRight, CalendarClock } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { retirementSliderRange, timelineRepair } from '@/lib/validation/fieldValidation'
import { useTimelineField } from './useCheckAssumptions'
import { useWorkspace } from './WorkspaceProvider'
import './timeline-hold.css'

const ages = ['currentAge', 'retirementAge', 'endAge'] as const

/** Keep a path back to a usable editor even when a phone's input sheet
 * covers the canvas, or a link opened straight into comparison. */
export function TimelineHold({ compact = false }: { compact?: boolean }) {
  const t = useTranslations('workspace.timelineHold')
  const timing = useTranslations('workspace.timing')
  const { openEditor } = useWorkspace()
  const params = useSimulationStore((state) => state.params)
  const fieldId = useTimelineField()
  const field = timelineRepair(params)
  if (!field || !fieldId) return null
  const {
    entryBounds: { min, max },
  } = retirementSliderRange(params)
  const message =
    field === 'currentAge'
      ? t('limit')
      : field === 'endAge'
        ? t('extend', { end: Math.max(params.retirementAge + 1, min + 1) })
        : min === max
          ? t('only', { age: min })
          : t('range', { min, max })
  const action = (
    <button
      type="button"
      className={compact ? 'ws-link-button' : 'workspace-button workspace-button-primary'}
      onClick={(event) => openEditor({ panel: 'person', fieldId }, event.currentTarget)}
    >
      {t(field)} <ArrowRight size={16} aria-hidden="true" />
    </button>
  )
  if (compact)
    return (
      <div className="ws-timing-dock" data-testid="timeline-hold-dock">
        <CalendarClock size={20} aria-hidden="true" />
        <span data-testid="run-status" data-state="invalid" role="status">
          {t('paused')}
        </span>
        <span className="ws-timing-guidance">{message}</span>
        {action}
      </div>
    )
  return (
    <div className="ws-timing-hold" data-testid="timeline-hold">
      <h3>{t(`heading.${field}`)}</h3>
      <p>{message}</p>
      <dl>
        {ages.map((age) => (
          <div key={age} data-repair={field === age || undefined}>
            <dt>{timing(age)}</dt>
            <dd>{params[age]}</dd>
          </div>
        ))}
      </dl>
      {action}
    </div>
  )
}
