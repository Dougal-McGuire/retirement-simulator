'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { AssumptionIssuesProvider } from '@/components/forms/fields/AssumptionIssues'
import type { AssumptionPanel, ColumnGroup } from '@/components/plans/planSections'
import {
  FlowGuardContext,
  FlowPendingContext,
  type FlowEditorGuard,
  type PendingFlow,
} from '@/components/forms/fields/flowEditorGuard'
import { DRAWER_OPEN_MIN_WIDTH, usePanelMode, workspaceWidth, type PanelMode } from './usePanelMode'
import { useStickyOffset } from './useStickyOffset'
import { useWorkspaceHash, type WorkspaceHashApi } from './useWorkspaceHash'
import { beginProgrammaticScroll, useWorkspaceUiStore } from './useWorkspaceUiStore'
import {
  formatWorkspaceHash,
  parseWorkspaceHash,
  revealWorkspaceRegion,
  type WorkspaceSectionId,
} from './workspaceNav'

export type { AssumptionPanel, ColumnGroup } from '@/components/plans/planSections'
export type { PanelMode } from './usePanelMode'

/**
 * Where an edit affordance leads: a group of the control column (optionally a
 * field in it). `{ section: 'withdrawal' }` is the Entnahme rule, i.e. the
 * column's `rule` group.
 */
export type EditTarget =
  | { panel: AssumptionPanel; fieldId?: string }
  | { section: 'withdrawal'; fieldId?: string }

export type WorkspaceMode = 'plan' | 'compare'

export interface ScrollToSectionOptions {
  /** Focus the section heading (for keyboard and screen-reader users). */
  focus?: boolean
  /** After the section opens, follow its lazily loaded field while the heading still owns focus. */
  fieldId?: string
  behavior?: ScrollBehavior
  /** The URL already names the section and any editor group. Let the
   * hash handler apply them together without replacing that URL. */
  fromHash?: boolean
}

export interface ExitCompareOptions {
  /** Go to this section instead of restoring the scroll position. */
  section?: WorkspaceSectionId
  /** With `section`: focus its heading (default true). */
  focus?: boolean
  fieldId?: string
  /** Return directly to a specific field from the comparison's change list. */
  editor?: { target: EditTarget; invoker?: HTMLElement | null }
  /** Land in the control column instead: unfold it and focus it ("edit this plan"). */
  column?: boolean
}

/**
 * The page-level API every workspace part talks to. Which groups are open
 * and whether the column is unfolded live in `useWorkspaceUiStore`, so that
 * toggling them does not re-render every consumer of this context.
 */
export interface WorkspaceApi {
  /** `plan` (head and sections beside the column) or `compare` (CompareView in their place). */
  mode: WorkspaceMode
  /** How the control column presents at this width. */
  panelMode: PanelMode
  /**
   * Opens a group of the control column (unfolding the drawer, or switching
   * the phone to "Eingaben"), scrolls the column to it and focuses the field,
   * or the group's header when no field is named. `invoker` gets focus back
   * when the column is folded again; when omitted, the focused element is
   * used.
   */
  openEditor: (target: EditTarget, invoker?: HTMLElement | null) => void
  /**
   * Leaves the column for what led into it (Escape does this): folds the
   * drawer / returns the phone to "Ergebnisse" and gives focus back to the
   * invoker. A desktop pane returns to the width it had before the jump.
   */
  closeEditor: () => void
  /** Opens or closes one group from its header. */
  toggleGroup: (group: ColumnGroup) => void
  /**
   * Unfolds or folds the column. `focus` moves focus
   * into the column on opening, back to where it came from on closing.
   */
  setColumnOpen: (open: boolean, opts?: { focus?: boolean }) => void
  /** Scrolls a section under the pinned chrome, marks it current and sets the hash. */
  scrollToSection: (id: WorkspaceSectionId, opts?: ScrollToSectionOptions) => void
  /** Enters compare mode (pushes `#compare`). */
  enterCompare: (invoker?: HTMLElement | null) => void
  /** Leaves compare mode: Back if `#compare` has its own entry after one of ours, otherwise in place. */
  exitCompare: (opts?: ExitCompareOptions) => void
}

/** A request to bring a group (and a field in it) into view in the column. */
export interface ColumnFocusRequest {
  group: ColumnGroup
  fieldId?: string
  /** Also move keyboard focus, e.g. for an explicit link to an input. */
  focus: boolean
  /** Increments with every request, so the same target can be asked for twice. */
  seq: number
}

/** Plumbing for the page shell and the control column; not part of the API. */
export interface WorkspaceInternals {
  pageRef: RefObject<HTMLDivElement | null>
  /** The latest request to show a group; the column acts on each new `seq`. */
  focusRequest: ColumnFocusRequest | null
  /** Drops the element Escape would return to (focus left the column by itself). */
  forgetInvoker: () => void
}

const WorkspaceContext = createContext<WorkspaceApi | null>(null)
const WorkspaceInternalsContext = createContext<WorkspaceInternals | null>(null)

export function useWorkspace(): WorkspaceApi {
  const api = useContext(WorkspaceContext)
  if (!api) throw new Error('useWorkspace must be used inside <WorkspaceProvider>')
  return api
}

export function useWorkspaceInternals(): WorkspaceInternals {
  const internals = useContext(WorkspaceInternalsContext)
  if (!internals) throw new Error('useWorkspaceInternals must be used inside <WorkspaceProvider>')
  return internals
}

/** Runs `fn` after the next paint (two frames), when React has committed and laid out. */
function afterPaint(fn: () => void) {
  window.requestAnimationFrame(() => window.requestAnimationFrame(fn))
}

/** Opening Inputs can take two frames. If the reader already chose a
 * field in that time, moving to the heading would interrupt their edit. */
function focusColumnTitle(fromTop = false) {
  const previous = document.activeElement
  afterPaint(() => {
    const current = document.activeElement
    if (current !== previous && current && current !== document.body) return
    const title = document.getElementById('edit-panel-title')
    if (!title?.getClientRects().length) return
    if (fromTop) {
      const body = document.querySelector<HTMLElement>('#edit-panel .ws-panel-body')
      if (body) body.scrollTop = 0
    }
    title.focus({ preventScroll: true })
  })
}

/** Polls for an element for up to `timeout` ms (dynamic chunks load asynchronously). */
function whenPresent<T>(find: () => T | null, then: (found: T) => void, timeout = 3000) {
  const started = performance.now()
  const tick = () => {
    const found = find()
    if (found) then(found)
    else if (performance.now() - started < timeout) window.requestAnimationFrame(tick)
  }
  window.requestAnimationFrame(tick)
}

function focusSection(heading: HTMLElement, fieldId?: string) {
  if (!heading.getClientRects().length || heading.closest('[inert]')) return
  heading.focus({ preventScroll: true })
  if (!fieldId || document.activeElement !== heading) return
  // The field's chunk can arrive long after the tab switch. Leave the user
  // wherever they went next, even if they later return to this same section.
  const section = heading.closest('section')
  if (!section) return
  const follow = () => {
    if (document.activeElement !== heading) return true
    const input = document.getElementById(fieldId)
    if (!input?.getClientRects().length || !section.contains(input) || input.closest('[inert]'))
      return false
    input.focus({ preventScroll: true })
    const hint = input.getAttribute('aria-describedby')?.split(' ')[0]
    revealWorkspaceRegion(input, (hint && document.getElementById(hint)) || input)
    return true
  }
  if (follow()) return
  const watch = new MutationObserver(() => {
    if (follow()) watch.disconnect()
  })
  watch.observe(section, { childList: true, subtree: true })
  heading.addEventListener('blur', () => watch.disconnect(), { once: true })
}

/** Replaces the URL hash without a history entry; `''` removes it. */
export function replaceHash(hash: string) {
  const url = hash ? hash : `${window.location.pathname}${window.location.search}`
  window.history.replaceState(null, '', url)
}

/**
 * Whether stepping Back from the current entry stays on this page and leaves
 * `#compare`, from the Navigation API (`null` where it is missing). False on a
 * fresh `#compare` landing (the entry before is another page) and after a
 * reload (older entries belong to the discarded document).
 */
function previousEntryIsOurs(): boolean | null {
  const navigation = (
    window as Window & {
      navigation?: {
        currentEntry: { index: number } | null
        entries: () => { url: string | null; sameDocument: boolean }[]
      }
    }
  ).navigation
  const current = navigation?.currentEntry
  if (!navigation || !current || typeof navigation.entries !== 'function') return null
  // Some WebKit sessions still report the original document after both
  // pushState and replaceState. Only trust the index if it describes this
  // URL. Otherwise the session knows whether we pushed #compare ourselves.
  const entries = navigation.entries()
  if (entries[current.index]?.url !== window.location.href) return null
  if (current.index <= 0) return false
  const previous = entries[current.index - 1]
  if (!previous?.sameDocument || !previous.url) return false
  return parseWorkspaceHash(new URL(previous.url).hash)?.compare !== true
}

interface CompareSession {
  scrollY: number
  invoker: HTMLElement | null
  prevHash: string
  /**
   * Compare has its own history entry with one of ours before it: we pushed
   * `#compare`, or Back/Forward/an edited URL brought us to one. Exit then
   * steps Back instead of rewriting the entry in place.
   */
  ownEntry: boolean
}

function BudgetEditorProvider({ children }: { children: ReactNode }) {
  const budgetGuard = useRef<FlowEditorGuard['current']>(null)
  const [form, setField] = useState<PendingFlow | null>(null)
  const [price, setPrice] = useState<string | null>(null)
  const quick = useRef<(() => boolean) | null>(null)
  const field = price ?? form?.field ?? null
  const incomplete = !price && Boolean(form?.invalid)
  const pending = useMemo(
    () => ({ field, incomplete, setField, setPrice, quick }),
    [field, incomplete]
  )

  // The working plan is persisted automatically. An unapplied item still
  // lives only in the open form and cannot survive a reload.
  useEffect(() => {
    if (!field) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [field])

  return (
    <FlowGuardContext.Provider value={budgetGuard}>
      <FlowPendingContext.Provider value={pending}>{children}</FlowPendingContext.Provider>
    </FlowGuardContext.Provider>
  )
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const panelMode = usePanelMode()
  const [mode, setMode] = useState<WorkspaceMode>('plan')
  const [focusRequest, setFocusRequest] = useState<ColumnFocusRequest | null>(null)

  const pageRef = useRef<HTMLDivElement | null>(null)
  /** Element that gets focus back when the drawer folds or the phone returns to "Ergebnisse". */
  const invokerRef = useRef<HTMLElement | null>(null)
  // Esc after a link into a hidden desktop pane should give the chart
  // its space back. A pane the reader opened explicitly stays open.
  const refoldOnEscape = useRef(false)
  // Remember deliberate width changes while rotating. The portrait drawer
  // has its own default and a focused input always takes precedence.
  const dockedFolded = useRef(false)
  // Synchronous mirrors of state, for handlers that run before a re-render.
  const modeRef = useRef<WorkspaceMode>('plan')
  const panelModeRef = useRef<PanelMode>(panelMode)
  const lastHashRef = useRef<string>('')
  const compareRef = useRef<CompareSession | null>(null)
  const pendingExitRef = useRef<ExitCompareOptions | null>(null)
  const exitFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /**
   * The group the URL names: the last one the reader opened (or a deep link
   * named). A reload opens it again; closing it takes it out of the hash.
   */
  const linkedGroupRef = useRef<ColumnGroup | undefined>(undefined)
  const focusSeqRef = useRef(0)

  // The drawer normally starts unfolded from 1000 px. Rotating a phone
  // while editing must not hide the control or blur an unfinished value.
  useEffect(() => {
    const ui = useWorkspaceUiStore.getState()
    const active = document.activeElement
    const editing =
      (panelModeRef.current === 'sheet' && ui.columnOpen) ||
      Boolean(
        active?.closest('#edit-panel-body') &&
        active.matches(
          'input, textarea, select, [role="slider"], .ws-slider-steps button, .ws-slider-restore'
        )
      )
    panelModeRef.current = panelMode
    refoldOnEscape.current = false
    const open =
      panelMode === 'docked'
        ? !dockedFolded.current
        : panelMode === 'drawer' && workspaceWidth() >= DRAWER_OPEN_MIN_WIDTH
    ui.setColumnOpen(open || editing)
  }, [panelMode])

  const writeHash = useCallback((hash: string) => {
    if (modeRef.current === 'compare') return
    // A previous router update may already have put this hash in
    // the address bar. Still remember the action, otherwise opening the
    // same group again looks like the second event of an earlier jump.
    lastHashRef.current = hash
    if (window.location.hash !== hash) replaceHash(hash)
  }, [])

  /** `#section`, or `#section:group` while the URL names a group. */
  const sectionHash = useCallback(
    (section: WorkspaceSectionId) =>
      formatWorkspaceHash({ compare: false, section, group: linkedGroupRef.current }),
    []
  )

  /** `undefined` → the focused element (unless it is inside the column); `null` → none. */
  const resolveInvoker = useCallback((invoker: HTMLElement | null | undefined) => {
    if (invoker !== undefined) return invoker
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || active === document.body) return null
    if (active.closest('#edit-panel')) return null
    return active
  }, [])

  const setColumnOpen = useCallback(
    (open: boolean, opts: { focus?: boolean } = {}) => {
      const ui = useWorkspaceUiStore.getState()
      refoldOnEscape.current = false
      if (panelModeRef.current === 'docked') dockedFolded.current = !open
      const changed = ui.columnOpen !== open
      ui.setColumnOpen(open)
      if (changed && !open && panelModeRef.current === 'sheet') {
        // A linked group would reopen Inputs on reload even after returning
        // to the chart. The column keeps the open groups in memory.
        linkedGroupRef.current = undefined
        writeHash(sectionHash(ui.activeSection))
      }
      if (!opts.focus || !changed) return
      if (open) return focusColumnTitle()
      afterPaint(() => {
        // On phones the heading may be several screens above the reader.
        // The active link is always visible without moving the canvas.
        const candidates = [
          invokerRef.current,
          document.querySelector<HTMLElement>('[data-column-toggle]'),
          document.querySelector<HTMLElement>('.ws-destinations [aria-current]'),
          document.getElementById(`${ui.activeSection}-title`),
        ]
        invokerRef.current = null
        candidates
          .find((node) => node?.isConnected && node.getClientRects().length > 0)
          ?.focus({ preventScroll: true })
      })
    },
    [sectionHash, writeHash]
  )

  const scrollToSection = useCallback(
    (id: WorkspaceSectionId, opts: ScrollToSectionOptions = {}) => {
      // On the phone the canvas is behind "Eingaben": a section jump goes back.
      if (panelModeRef.current === 'sheet' && !opts.fromHash) {
        linkedGroupRef.current = undefined
        invokerRef.current = null
        useWorkspaceUiStore.getState().setColumnOpen(false)
      }
      beginProgrammaticScroll()
      useWorkspaceUiStore.getState().setActiveSection(id)
      if (!opts.fromHash) writeHash(sectionHash(id))
      window.scrollTo({ top: 0, behavior: 'instant' })
      if (opts.focus || opts.fieldId) {
        whenPresent(
          () => document.getElementById(`${id}-title`),
          (heading) => focusSection(heading, opts.fieldId),
          1500
        )
      }
    },
    [writeHash, sectionHash]
  )

  /** Brings a group into view in the column; `link` puts it into the URL. */
  const showGroup = useCallback(
    (
      group: ColumnGroup,
      opts: { fieldId?: string; focus: boolean; link: boolean; unfold: boolean }
    ) => {
      const ui = useWorkspaceUiStore.getState()
      ui.setGroupOpen(group, true)
      if (opts.unfold) ui.setColumnOpen(true)
      if (opts.link) {
        linkedGroupRef.current = group
        writeHash(sectionHash(ui.activeSection))
      }
      focusSeqRef.current += 1
      setFocusRequest({ group, fieldId: opts.fieldId, focus: opts.focus, seq: focusSeqRef.current })
    },
    [writeHash, sectionHash]
  )

  const openEditor = useCallback(
    (target: EditTarget, invoker?: HTMLElement | null) => {
      const group: ColumnGroup = 'section' in target ? 'rule' : target.panel
      const who = resolveInvoker(invoker)
      if (who) invokerRef.current = who
      if (panelModeRef.current === 'docked' && !useWorkspaceUiStore.getState().columnOpen) {
        refoldOnEscape.current = true
      }
      showGroup(group, { fieldId: target.fieldId, focus: true, link: true, unfold: true })
    },
    [resolveInvoker, showGroup]
  )

  const closeEditor = useCallback(() => {
    if (panelModeRef.current !== 'docked' || refoldOnEscape.current) {
      setColumnOpen(false, { focus: true })
      return
    }
    // The pane was already open. Just return to the control that led here.
    const invoker = invokerRef.current
    invokerRef.current = null
    if (invoker?.isConnected && invoker.getClientRects().length > 0) invoker.focus()
  }, [setColumnOpen])

  /** Focus left the column on its own: there is no way back to remember. */
  const forgetInvoker = useCallback(() => {
    refoldOnEscape.current = false
    invokerRef.current = null
  }, [])

  const toggleGroup = useCallback(
    (group: ColumnGroup) => {
      const ui = useWorkspaceUiStore.getState()
      // When the header is at the bottom, opening it can put every
      // control below the fold. Use the same column scroll as a link.
      if (!ui.openGroups.includes(group)) {
        showGroup(group, { focus: false, link: true, unfold: false })
        return
      }
      ui.setGroupOpen(group, false)
      if (linkedGroupRef.current === group) linkedGroupRef.current = undefined
      writeHash(sectionHash(ui.activeSection))
    },
    [writeHash, sectionHash, showGroup]
  )

  // ---- Compare mode ------------------------------------------------------

  const finishExitCompare = useCallback(
    (onExited?: () => void) => {
      if (exitFallbackRef.current) clearTimeout(exitFallbackRef.current)
      exitFallbackRef.current = null
      if (modeRef.current !== 'compare') return
      const session = compareRef.current
      const opts = pendingExitRef.current ?? {}
      pendingExitRef.current = null
      compareRef.current = null
      modeRef.current = 'plan'
      useWorkspaceUiStore.setState({ comparison: null })
      setMode('plan')
      const nextHash = window.location.hash
      lastHashRef.current = nextHash
      const hashMovedElsewhere = session === null || nextHash !== session.prevHash
      afterPaint(() => {
        if (opts.editor) {
          openEditor(opts.editor.target, opts.editor.invoker)
          return
        }
        if (opts.column) {
          beginProgrammaticScroll()
          window.scrollTo({ top: 0, behavior: 'instant' })
          setColumnOpen(true)
          focusColumnTitle()
          return
        }
        if (opts.section) {
          scrollToSection(opts.section, {
            focus: opts.focus ?? true,
            fieldId: opts.fieldId,
            behavior: 'instant',
          })
          return
        }
        if (onExited && hashMovedElsewhere) {
          onExited()
          return
        }
        beginProgrammaticScroll()
        window.scrollTo({ top: session?.scrollY ?? 0, behavior: 'instant' })
        const invoker = session?.invoker
        const target = invoker?.isConnected ? invoker : document.getElementById('result-title')
        target?.focus({ preventScroll: true })
      })
    },
    [openEditor, scrollToSection, setColumnOpen]
  )

  /**
   * `source`: `ui` pushes `#compare`; `landing` (the page opened on
   * `#compare`) and `history` (Back/Forward or an edited URL reached a
   * `#compare` entry) find the URL already there.
   */
  const enterCompare = useCallback(
    (invoker?: HTMLElement | null, source: 'ui' | 'landing' | 'history' = 'ui') => {
      if (modeRef.current === 'compare') return
      const push = source === 'ui'
      // The comparison takes the whole page: the phone leaves "Eingaben".
      if (panelModeRef.current === 'sheet') useWorkspaceUiStore.getState().setColumnOpen(false)
      compareRef.current = {
        scrollY: window.scrollY,
        invoker: resolveInvoker(invoker),
        prevHash: window.location.hash === '#compare' ? '' : window.location.hash,
        // Reached through history, the entry before is (nearly always) ours;
        // the Navigation API, where present, settles it on exit.
        ownEntry: source !== 'landing',
      }
      if (push) {
        lastHashRef.current = '#compare'
        window.history.pushState(null, '', '#compare')
      }
      modeRef.current = 'compare'
      setMode('compare')
      // To the top and onto the title in one step, once the (code-split)
      // comparison is on the page. A scroll of its own a frame or two later
      // could land after the reader had already scrolled into the comparison
      // — on a slow frame clock (headless WebKit: ~250 ms a frame) it did.
      whenPresent(
        () => document.getElementById('compare-title'),
        (title) => {
          window.scrollTo({ top: 0, behavior: 'instant' })
          title.focus({ preventScroll: true })
        },
        15000
      )
    },
    [resolveInvoker]
  )

  const exitCompare = useCallback(
    (opts: ExitCompareOptions = {}) => {
      if (modeRef.current !== 'compare') return
      pendingExitRef.current = opts
      const session = compareRef.current
      if (session && (previousEntryIsOurs() ?? session.ownEntry)) {
        // Back leaves our entry (so the next Back leaves the page, with no
        // duplicate in between); the popstate handler finishes the exit. A
        // fallback covers a Back that never reports (history edited under us).
        session.ownEntry = false
        window.history.back()
        exitFallbackRef.current = setTimeout(finishExitCompare, 600)
        return
      }
      lastHashRef.current = session?.prevHash ?? ''
      replaceHash(session?.prevHash ?? '')
      finishExitCompare()
    },
    [finishExitCompare]
  )

  // ---- Page-level wiring --------------------------------------------------

  useStickyOffset(pageRef)

  const hashApi = useMemo<WorkspaceHashApi>(
    () => ({
      lastHashRef,
      isComparing: () => modeRef.current === 'compare',
      scrollToSection,
      applyGroup: (named, implied) => {
        // The URL is already what was parsed: remember the group it names
        // (or that it names none) without writing it back.
        linkedGroupRef.current = named
        if (named) {
          showGroup(named, { focus: true, link: false, unfold: true })
          return
        }
        // A bare section is about the canvas: the phone shows "Ergebnisse".
        if (panelModeRef.current === 'sheet') useWorkspaceUiStore.getState().setColumnOpen(false)
        if (implied) showGroup(implied, { focus: false, link: false, unfold: false })
      },
      focusColumn: () => {
        const ui = useWorkspaceUiStore.getState()
        ui.setColumnOpen(true)
        focusColumnTitle(true)
      },
      enterCompare: (source) => enterCompare(null, source),
      finishExitCompare,
    }),
    [scrollToSection, showGroup, enterCompare, finishExitCompare]
  )
  const navigateToSection = useWorkspaceHash(hashApi)

  // Compare on phones: the wrapped header slides up behind the pinned chrome
  // until only its exit row is left pinned. `--ws-compare-pin` is how far —
  // the offset of "Vergleich beenden" in the header, less a little air.
  useEffect(() => {
    const page = pageRef.current
    if (mode !== 'compare' || !page) return
    let cancelled = false
    let observer: ResizeObserver | null = null
    let detach: (() => void) | null = null
    const measure = (header: HTMLElement) => {
      const exit = header.querySelector<HTMLElement>('[data-testid="compare-exit"]')
      const rect = header.getBoundingClientRect()
      const pin = exit ? exit.getBoundingClientRect().top - rect.top - 8 : 0
      page.style.setProperty('--ws-compare-height', `${Math.ceil(rect.height)}px`)
      page.style.setProperty('--ws-compare-pin', `${Math.max(0, Math.round(pin))}px`)
    }
    // Focus on a plan chip hidden behind the chrome (Tab, Shift+Tab): scroll
    // back until the header sits whole under it. Scrolling, not re-pinning
    // the header, so the exit button never moves under a pointer.
    const reveal = (event: FocusEvent) => {
      const target = event.target
      // A pointer press can focus a chip before the click. On short
      // screens, scrolling the dock back then moves it away from the pointer.
      if (
        !(target instanceof HTMLElement) ||
        !target.matches(':focus-visible') ||
        target.closest('[data-testid="compare-exit"]')
      )
        return
      const { stickyTop } = useWorkspaceUiStore.getState()
      if (target.getBoundingClientRect().top >= stickyTop) return
      // The header leads the view, so the view's top is the header's own place.
      const home = (event.currentTarget as HTMLElement).parentElement?.getBoundingClientRect().top
      if (home !== undefined && home < stickyTop)
        window.scrollBy({ top: home - stickyTop, behavior: 'instant' })
    }
    // CompareView is code-split: wait for its header.
    whenPresent(
      () => (cancelled ? page : page.querySelector<HTMLElement>('.compare-header')),
      (header) => {
        if (cancelled || header === page) return
        measure(header)
        observer = new ResizeObserver(() => measure(header))
        observer.observe(header)
        header.addEventListener('focusin', reveal)
        detach = () => header.removeEventListener('focusin', reveal)
      },
      15000
    )
    return () => {
      cancelled = true
      observer?.disconnect()
      detach?.()
      page.style.removeProperty('--ws-compare-pin')
      page.style.removeProperty('--ws-compare-height')
    }
  }, [mode])

  // Warm the code-split group bodies while the reader looks at results.
  useEffect(() => {
    const warm = () =>
      void import('./edit/panelContent')
        .then((m) => m.preloadPanelContent())
        // Only a warm-up: opening a group loads (and retries) for real.
        .catch(() => {})
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(warm, { timeout: 4000 })
      return () => window.cancelIdleCallback(handle)
    }
    const timer = setTimeout(warm, 2000)
    return () => clearTimeout(timer)
  }, [])

  useEffect(
    () => () => {
      if (exitFallbackRef.current) clearTimeout(exitFallbackRef.current)
    },
    []
  )

  const api = useMemo<WorkspaceApi>(
    () => ({
      mode,
      panelMode,
      // The pinned results are still interactive in a comparison. The
      // canvas and inputs are hidden until the comparison has finished
      // leaving, including the Back navigation for an in-page entry.
      openEditor: (target, invoker) => {
        if (modeRef.current === 'compare') exitCompare({ editor: { target, invoker } })
        else openEditor(target, invoker)
      },
      closeEditor,
      toggleGroup,
      setColumnOpen,
      scrollToSection: (id, opts) => {
        if (modeRef.current === 'compare')
          exitCompare({ section: id, focus: opts?.focus, fieldId: opts?.fieldId })
        else navigateToSection(id, opts)
      },
      enterCompare: (invoker?: HTMLElement | null) => enterCompare(invoker),
      exitCompare,
    }),
    [
      mode,
      panelMode,
      openEditor,
      closeEditor,
      toggleGroup,
      setColumnOpen,
      navigateToSection,
      enterCompare,
      exitCompare,
    ]
  )

  const internals = useMemo<WorkspaceInternals>(
    () => ({ pageRef, focusRequest, forgetInvoker }),
    [focusRequest, forgetInvoker]
  )

  return (
    <WorkspaceContext.Provider value={api}>
      <WorkspaceInternalsContext.Provider value={internals}>
        <AssumptionIssuesProvider>
          <BudgetEditorProvider>{children}</BudgetEditorProvider>
        </AssumptionIssuesProvider>
      </WorkspaceInternalsContext.Provider>
    </WorkspaceContext.Provider>
  )
}
