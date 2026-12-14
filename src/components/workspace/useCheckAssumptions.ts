'use client'

import { useCallback } from 'react'
import { useAssumptionIssues } from '@/components/forms/fields/AssumptionIssues'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { timelineRepair, type TimelineAges } from '@/lib/validation/fieldValidation'
import { useWorkspace } from './WorkspaceProvider'

export function timelineFieldId(ages: TimelineAges) {
  const field = timelineRepair(ages)
  if (!field) return null
  return field === 'retirementAge' ? 'editor-retirementAge-input' : `editor-${field}`
}

export function useTimelineField() {
  return useSimulationStore((state) => timelineFieldId(state.params))
}

/** Submissions must never substitute an accepted prefix or a previous
 * value for a visible error. Discard, Undo and other edits remain usable. */
export function useCheckAssumptions() {
  const { openEditor } = useWorkspace()
  const issues = useAssumptionIssues()
  const [first] = issues
  const timing = useTimelineField()
  const check = useCallback(() => {
    if (!first) {
      if (!timing) return true
      openEditor({ panel: 'person', fieldId: timing })
      return false
    }
    const { group, fieldId } = first
    openEditor(group === 'rule' ? { section: 'withdrawal', fieldId } : { panel: group, fieldId })
    return false
  }, [first, openEditor, timing])
  const cancelRejected = () => issues.forEach((issue) => issue.cancel())
  // A cross-field conflict is part of the working copy. A saved plan
  // with an old conflict must still be switchable without a draft prompt.
  return { refused: Boolean(first), check, cancelRejected, timing }
}
