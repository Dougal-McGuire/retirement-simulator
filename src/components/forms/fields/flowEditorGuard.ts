'use client'

import { createContext, useCallback, useContext, type RefObject } from 'react'
import type { CashFlow } from '@/types'

interface FlowEditor {
  /** Read on demand without broadcasting keystrokes. The name is available
   * even when a validation error prevents previewing the payment. */
  pendingItem: () => { name: string; flow: CashFlow | null } | null
  /** Navigation asks what to do with an unfinished item. */
  leave: (proceed: () => void, reason?: 'language') => void
  /** Explicit Save includes the item. On failure return the first invalid field. */
  commit: (restoreFocus: boolean) => string | null
}

export type FlowEditorGuard = RefObject<FlowEditor | null>

export const FlowGuardContext = createContext<FlowEditorGuard | null>(null)

/** A notice can be used after the reader starts typing in another item. */
export function useHasPendingItem() {
  const guard = useContext(FlowGuardContext)
  return useCallback(() => Boolean(guard?.current?.pendingItem()), [guard])
}

export type PendingFlow = { field: string; invalid: boolean }

/** Only field id and validity travel to the plan bar. Partially typed values stay
 * in the form until they pass validation and the reader applies them. */
export const FlowPendingContext = createContext<{
  field: string | null
  incomplete: boolean
  setField: (form: PendingFlow | null) => void
  setPrice: (id: string | null) => void
  quick: RefObject<(() => boolean) | null>
} | null>(null)

export function leaveFlowEditor(
  guard: FlowEditorGuard | null,
  proceed: () => void,
  reason?: 'language'
) {
  if (guard?.current) guard.current.leave(proceed, reason)
  else proceed()
}
