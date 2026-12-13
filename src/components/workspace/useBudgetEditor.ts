'use client'

import { useCallback, useContext, type MouseEvent } from 'react'
import {
  FlowGuardContext,
  FlowPendingContext,
  leaveFlowEditor,
} from '@/components/forms/fields/flowEditorGuard'
import { useWorkspace } from './WorkspaceProvider'

/** Plan commands read the current store after this synchronous commit. A
 * validation error can be inside the folded column or the other phone view. */
export function useBudgetEditor() {
  const guard = useContext(FlowGuardContext)
  const { field, quick, incomplete } = useContext(FlowPendingContext) ?? {}
  const { openEditor } = useWorkspace()

  // Ordinary blur keeps the previous amount if a value is invalid. A tap
  // on Save must validate before blur. WebKit sends a mouse down even
  // after a cancelled pointer down on touch screens.
  const keepAmountFocus = (event: MouseEvent) => {
    if (quick?.current && event.button === 0) event.preventDefault()
  }
  const commitAmount = useCallback(() => quick?.current?.() ?? true, [quick])

  const commit = useCallback(
    (restoreFocus = false) => {
      if (!commitAmount()) return false
      const invalid = guard?.current?.commit(restoreFocus)
      if (!invalid) return true
      openEditor({ panel: 'flows', fieldId: invalid })
      return false
    },
    [commitAmount, guard, openEditor]
  )

  const leave = useCallback(
    (proceed: () => void) => {
      if (field) leaveFlowEditor(guard, proceed)
      else proceed()
    },
    [field, guard]
  )

  const pendingItem = useCallback(() => guard?.current?.pendingItem() ?? null, [guard])
  return { field, incomplete, commit, leave, keepAmountFocus, commitAmount, pendingItem }
}
