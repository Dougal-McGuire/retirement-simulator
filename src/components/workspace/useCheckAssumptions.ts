'use client'

import { useCallback } from 'react'
import { useAssumptionIssues } from '@/components/forms/fields/AssumptionIssues'
import { useWorkspace } from './WorkspaceProvider'

/** Submissions must never substitute an accepted prefix or a previous
 * value for a visible error. Discard, Undo and other edits remain usable. */
export function useCheckAssumptions() {
  const { openEditor } = useWorkspace()
  const issues = useAssumptionIssues()
  const [first] = issues
  const check = useCallback(() => {
    if (!first) return true
    const { group, fieldId } = first
    openEditor(group === 'rule' ? { section: 'withdrawal', fieldId } : { panel: group, fieldId })
    return false
  }, [first, openEditor])
  const cancelRejected = () => issues.forEach((issue) => issue.cancel())
  return { refused: Boolean(first), check, cancelRejected }
}
