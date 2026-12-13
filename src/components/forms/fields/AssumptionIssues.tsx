'use client'

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { revealFocusedField } from '@/components/workspace/edit/focusField'
import type { ColumnGroup } from '@/components/plans/planSections'

export const AssumptionGroup = createContext<ColumnGroup | null>(null)

interface Issue {
  group: ColumnGroup
  fieldId: string
  cancel: () => void
}

const Issues = createContext<readonly Issue[]>([])
const Register = createContext<((issue: Issue) => () => void) | null>(null)

/** A rejected entry belongs to its input, never to the saved plan. Keep
 * only the address of that input while its correction is visible. */
export function AssumptionIssuesProvider({ children }: { children: ReactNode }) {
  const [issues, setIssues] = useState<Issue[]>([])
  const register = useCallback((issue: Issue) => {
    setIssues((old) => [...old, issue])
    return () => setIssues((old) => old.filter((current) => current !== issue))
  }, [])
  return (
    <Register.Provider value={register}>
      <Issues.Provider value={issues}>{children}</Issues.Provider>
    </Register.Provider>
  )
}

/** Setup and other stand-alone forms have their own submission rules. */
export function useAssumptionIssue(fieldId: string, refused: boolean, cancel: () => void) {
  const latest = useRef(cancel)
  useLayoutEffect(() => {
    latest.current = cancel
  }, [cancel])
  const group = useContext(AssumptionGroup)
  const register = useContext(Register)
  useLayoutEffect(() => {
    if (!refused || !register || !group) return
    return register({ group, fieldId, cancel: () => latest.current() })
  }, [fieldId, group, refused, register])
  // Showing and clearing a correction can both shift the focused input.
  // On a short screen the column itself stays the same size, so its
  // ResizeObserver cannot tell us when the field moves under the header.
  useLayoutEffect(() => {
    if (!group) return
    const input = document.getElementById(fieldId)
    if (input !== document.activeElement || !input) return
    const frame = requestAnimationFrame(() => {
      const body = input.closest<HTMLElement>('.ws-panel-body')
      if (body && input === document.activeElement) revealFocusedField(body)
    })
    return () => cancelAnimationFrame(frame)
  }, [fieldId, group, refused])
  return group !== null
}

export function useAssumptionIssues() {
  return useContext(Issues)
}
