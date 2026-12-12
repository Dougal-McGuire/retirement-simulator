'use client'

import { createContext, type RefObject } from 'react'

/** One inline editor can be active. A step change or panel collapse would
 * unmount its fields, so give the editor a chance to keep the draft. */
export type FlowEditorGuard = RefObject<((proceed: () => void) => void) | null>

export const FlowGuardContext = createContext<FlowEditorGuard | null>(null)

export function leaveFlowEditor(guard: FlowEditorGuard, proceed: () => void) {
  if (guard.current) guard.current(proceed)
  else proceed()
}
