'use client'

import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type { ColumnGroup } from '@/components/plans/planSections'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import type { ScrollToSectionOptions } from './WorkspaceProvider'
import {
  groupForTarget,
  parseWorkspaceHash,
  type WorkspaceHash,
  type WorkspaceSectionId,
} from './workspaceNav'

export interface WorkspaceHashApi {
  /** The hash the page itself last wrote; events for it are ours and ignored. */
  lastHashRef: RefObject<string>
  isComparing: () => boolean
  scrollToSection: (id: WorkspaceSectionId, opts?: ScrollToSectionOptions) => void
  /**
   * The column part of a hash: `named` is the group after the colon (opened,
   * shown and focused; it stays in the URL), `implied` the one a bare section
   * opens beside it (`#withdrawal` → the rule), without moving focus.
   */
  applyGroup: (named: ColumnGroup | undefined, implied: ColumnGroup | undefined) => void
  /** `#assumptions`: unfolds the column and focuses it. */
  focusColumn: () => void
  /**
   * Enters compare without pushing (the URL already says `#compare`):
   * `landing` on load, `history` when Back/Forward or an edited URL reached a
   * `#compare` entry (its exit then steps Back instead of rewriting it).
   */
  enterCompare: (source: 'landing' | 'history') => void
  /** Leaves compare after the URL moved off `#compare` (Back, or an edited URL). */
  finishExitCompare: (onExited?: () => void) => void
}

type SectionHash = Extract<WorkspaceHash, { compare: false }>

/**
 * The URL side of the workspace.
 *
 * - On load (after hydration and once the store has read localStorage) a
 *   section hash activates that tab; `#assumptions` focuses the control
 *   column; a `:group` suffix opens that group in the column and shows it;
 *   `#compare` enters compare mode. Anything else is left alone.
 * - Back/Forward and hand-edited hashes (`popstate`, `hashchange`) move
 *   between compare and the sections. The two events usually arrive in a
 *   pair; the second is recognised by its unchanged hash and ignored.
 */
export function useWorkspaceHash(api: WorkspaceHashApi) {
  const apiRef = useRef(api)
  useEffect(() => {
    apiRef.current = api
  }, [api])

  // Each section is its own top-level tab starting at the top of the canvas,
  // so no lazy content above it can displace it and no post-jump ResizeObserver
  // hold is needed (one would snap mobile scrolling back to the top).
  const landOn = useCallback((section: WorkspaceSectionId, opts?: ScrollToSectionOptions) => {
    apiRef.current.scrollToSection(section, opts)
  }, [])

  useEffect(() => {
    let cancelled = false

    /** Canvas first, then the column: on the phone a named group ends on "Eingaben". */
    const apply = (parsed: SectionHash, behavior?: ScrollBehavior) => {
      if (parsed.section !== 'assumptions') landOn(parsed.section, { behavior, keepColumn: true })
      apiRef.current.applyGroup(parsed.group, groupForTarget(parsed.section))
      if (parsed.section === 'assumptions' && !parsed.group) apiRef.current.focusColumn()
    }

    const applyInitial = () => {
      if (cancelled) return
      const { lastHashRef } = apiRef.current
      const hash = window.location.hash
      lastHashRef.current = hash
      const parsed = parseWorkspaceHash(hash)
      if (!parsed) return
      if (parsed.compare) {
        apiRef.current.enterCompare('landing')
        return
      }
      // Two frames: the column's presentation is known and the sections are laid out.
      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => {
          if (!cancelled) apply(parsed, 'instant')
        })
      )
    }
    // No `persist` API without web storage: the store is in memory and ready.
    const persist = useSimulationStore.persist
    const unsubscribe =
      (persist?.hasHydrated() ?? true)
        ? (applyInitial(), undefined)
        : persist.onFinishHydration(applyInitial)

    const onNavigate = () => {
      const current = apiRef.current
      const hash = window.location.hash
      // The second event of a popstate/hashchange pair: already handled, and
      // it must not cancel the hold the first one started.
      if (hash === current.lastHashRef.current) return
      current.lastHashRef.current = hash
      const parsed = parseWorkspaceHash(hash)
      if (current.isComparing()) {
        if (!parsed?.compare) {
          current.finishExitCompare(parsed ? () => apply(parsed, 'instant') : undefined)
        }
        return
      }
      if (!parsed) return
      if (parsed.compare) {
        current.enterCompare('history')
        return
      }
      apply(parsed)
    }
    window.addEventListener('popstate', onNavigate)
    window.addEventListener('hashchange', onNavigate)
    return () => {
      cancelled = true
      unsubscribe?.()
      window.removeEventListener('popstate', onNavigate)
      window.removeEventListener('hashchange', onNavigate)
    }
  }, [landOn])

  return landOn
}
