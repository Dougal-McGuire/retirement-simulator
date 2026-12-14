'use client'

import { AlertTriangle, ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useUpdateParams } from '@/lib/stores/simulationStore'
import {
  timelineCorrection,
  type TimelineAges,
  type TimelineIssue,
} from '@/lib/validation/fieldValidation'
import { focusField } from '@/components/workspace/edit/focusField'
import { focusSetupField } from '../focusSetupField'
import { useTimelineCorrection } from './useTimelineCorrection'
import './timeline-notice.css'

interface TimelineNoticeProps {
  setup?: boolean
  ages: TimelineAges
  issues: TimelineIssue[]
  refused: boolean
}

/** A date can be valid by itself and still conflict with another field.
 * Never overwrite a refused text entry or silently edit two dates at once. */
export function TimelineNotice({ setup = false, ages, issues, refused }: TimelineNoticeProps) {
  const t = useTranslations('setup.validation')
  const update = useUpdateParams()
  const fix = useTimelineCorrection(ages)
  const id = setup ? 'setup-age-issues' : 'editor-age-issues'
  const messageId = `${id}-message`
  if (!issues.length) return null
  function choose(button: HTMLButtonElement) {
    if (!fix || refused) return
    const { field, age } = fix
    let target = field
    if (age !== null) {
      const patch = field === 'endAge' ? { endAge: age } : { retirementAge: age }
      const next = timelineCorrection({ ...ages, ...patch })
      target = next?.field ?? field
      update(patch)
    }
    const active = document.activeElement
    const panel = button.closest<HTMLElement>('.ws-panel-body')
    requestAnimationFrame(() => {
      if (document.activeElement !== active && document.activeElement !== document.body) return
      const prefix = setup ? '' : 'editor-'
      let fieldId = prefix + (target === 'retirementAge' ? 'retirementAge-input' : target)
      // An accepted single year disables the retirement control.
      if (document.getElementById(fieldId)?.matches(':disabled')) fieldId = prefix + 'endAge'
      const node = document.getElementById(fieldId)
      if (!node) return
      if (setup) focusSetupField(node)
      else if (panel) focusField(fieldId, panel, { flash: false })
    })
  }
  return (
    <div
      id={id}
      role={fix ? 'alert' : 'status'}
      tabIndex={-1}
      data-testid={setup ? 'wizard-timeline-issues' : 'editor-timeline-issues'}
      data-tone={fix ? 'danger' : 'warn'}
      className="timeline-notice"
    >
      <AlertTriangle size={16} aria-hidden="true" />
      <div>
        {fix ? (
          <p id={messageId}>{fix.message}</p>
        ) : (
          issues.map((issue) => <p key={issue.id}>{t(issue.id)}</p>)
        )}
        {fix && !refused && (
          <button
            type="button"
            onClick={(event) => choose(event.currentTarget)}
            aria-describedby={messageId}
          >
            <span>{fix.action}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}
