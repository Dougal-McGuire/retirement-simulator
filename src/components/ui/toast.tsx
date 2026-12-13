'use client'

import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  type CSSProperties,
  type FocusEvent,
  type ReactNode,
} from 'react'
import { ToastBar, resolveValue, useToaster, type ToastOptions } from 'react-hot-toast'
import { Check, Loader, TriangleAlert } from 'lucide-react'
import { pruneUndos, runLatestUndo } from './undoRegistry'

/**
 * App-wide toast overlay.
 *
 * Toasts used to land top-right, where the simulation page keeps its sticky
 * chrome and its tab strip: an "undo" card would sit *inside* the reading flow,
 * covering the comparison chart on desktop and reading as a page section on a
 * 390px screen. Bottom-right (bottom-centre on mobile) is out of the way of
 * everything the user is looking at, and above every other layer.
 *
 * A timed toast's dismissal pauses while the pointer is over the stack *or
 * focus is inside it* (keyboard users reach it with Tab). Action toasts — an
 * Undo, "switch to it" — never time out at all (`showActionToast`): they stay
 * until acted on or closed, and the latest Undo also answers Ctrl/Cmd+Z.
 * Motion follows `prefers-reduced-motion` (react-hot-toast's ToastBar then
 * fades without the slide, and the stack does not glide).
 */

/** Default life of a timed toast, in ms. */
export const TOAST_DURATION = 8000

const TOAST_OPTIONS: ToastOptions & {
  success: ToastOptions
  error: ToastOptions
  loading: ToastOptions
} = {
  duration: TOAST_DURATION,
  className: 'max-w-[calc(100vw-1.5rem)] sm:max-w-[24rem]',
  // Match the shared surface and corner radius in both colour schemes.
  style: {
    background: 'var(--surface-raised)',
    color: 'var(--ui-text)',
    border: '1px solid var(--line-strong)',
    borderRadius: 'var(--ui-radius)',
    padding: '12px 16px',
    fontSize: '14px',
    boxShadow: 'var(--shadow-lg)',
    maxWidth: 'min(24rem, 100%)',
    overflowWrap: 'anywhere',
  },
  success: {
    duration: 4000,
    icon: <Check size={18} color="var(--ok)" aria-hidden="true" />,
  },
  error: {
    icon: <TriangleAlert size={18} color="var(--danger)" aria-hidden="true" />,
    duration: 6000,
  },
  loading: {
    icon: (
      <Loader
        size={18}
        color="var(--accent)"
        className="motion-safe:animate-spin"
        aria-hidden="true"
      />
    ),
  },
}

const GUTTER = 12

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** Text fields keep the browser's own undo. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) {
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color'].includes(
      target.type
    )
  }
  return false
}

type NoticeHost = {
  register: (active: boolean) => void
  notices: ReactNode
}

const DialogNoticeContext = createContext<NoticeHost | null>(null)
const InputNoticeContext = createContext<NoticeHost | null>(null)
type NoticeProps = { returnFocusRef: RefObject<HTMLElement | null> }

/** Keep these actions inside a modal's focus trap. */
export function DialogNotices({ returnFocusRef, label }: NoticeProps & { label: string }) {
  const host = useContext(DialogNoticeContext)
  return <InlineNotices host={host} label={label} returnFocusRef={returnFocusRef} />
}

/** In a short phone viewport a floating Undo can hide the entire next
 * control. Route just the restoration into the existing Inputs header. */
export function InputUndoNotice({ returnFocusRef }: NoticeProps) {
  const host = useContext(InputNoticeContext)
  return <InlineNotices host={host} returnFocusRef={returnFocusRef} />
}

function InlineNotices({
  host,
  label,
  returnFocusRef,
}: NoticeProps & { host: NoticeHost | null; label?: string }) {
  const { register, notices } = host ?? {}
  const focused = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  // A second notice can overflow on a short screen. Only introduce a
  // separate Tab stop if keyboard scrolling is actually needed.
  useLayoutEffect(() => {
    const box = root.current
    if (!box || !label) return
    const update = () => {
      if (box.scrollHeight > box.clientHeight) box.tabIndex = 0
      else box.removeAttribute('tabindex')
    }
    const observer = new ResizeObserver(update)
    observer.observe(box)
    for (const child of box.children) observer.observe(child)
    update()
    return () => observer.disconnect()
  }, [notices, label])
  useLayoutEffect(() => {
    register?.(true)
    return () => register?.(false)
  }, [register])
  useLayoutEffect(() => {
    if (focused.current && !root.current?.contains(document.activeElement)) {
      focused.current = false
      returnFocusRef.current?.focus({ preventScroll: !label })
    }
  }, [notices, returnFocusRef, label])
  return (
    <div
      ref={root}
      className={label ? 'dialog-notices' : 'input-undo-notice'}
      role={label ? 'region' : undefined}
      aria-label={label}
      onFocus={() => {
        focused.current = true
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
          focused.current = false
      }}
    >
      {notices}
    </div>
  )
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [inDialog, setInDialog] = useState(false)
  const [inInputs, setInInputs] = useState(false)
  const { toasts, handlers } = useToaster(TOAST_OPTIONS)
  const { startPause, endPause, calculateOffset, updateHeight } = handlers
  const hovered = useRef(false)
  const focused = useRef(false)
  const sync = useCallback(() => {
    if (hovered.current || focused.current) startPause()
    else endPause()
  }, [startPause, endPause])

  // A toast dismissed from elsewhere (a plan switch) takes its Undo with it.
  useEffect(() => {
    pruneUndos(new Set(toasts.filter((item) => item.visible).map((item) => item.id)))
  }, [toasts])

  // Ctrl/Cmd+Z runs the most recent toast's Undo (outside text fields).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey)) return
      if (event.altKey || event.shiftKey || event.defaultPrevented) return
      if (isTextEntry(event.target)) return
      const modal = '[aria-modal="true"][data-state="open"]'
      if (document.querySelector(modal)) {
        // Only a shortcut inside the focused dialog may run. A nested
        // confirmation or an unrelated modal must leave older undos alone.
        if (!(event.target instanceof HTMLElement)) return
        const action = event.target
          .closest(modal)
          ?.querySelector<HTMLButtonElement>(
            '.dialog-notices button[aria-keyshortcuts~="Control+Z"]'
          )
        if (action) {
          event.preventDefault()
          action.click()
        }
        return
      }
      if (runLatestUndo()) event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const reduced = prefersReducedMotion()
  const routed = inDialog
    ? toasts.filter((item) => item.className?.includes('ui-dialog-notice'))
    : []
  // The restoration notice has a single lifetime and shortcut. Change
  // where it is mounted rather than copying the action or its handler.
  const inputUndo = inInputs
    ? toasts.find((item) => item.visible && item.className?.includes('ui-input-notice'))
    : undefined
  const inputNotice = inputUndo && (
    <div key={inputUndo.id} className={inputUndo.className} {...inputUndo.ariaProps}>
      {resolveValue(inputUndo.message, inputUndo)}
    </div>
  )
  // ToastBar otherwise starts transparent until the floating stack measures
  // its height. An inline notice is already in flow and needs no positioning.
  const notices = routed
    .filter((item) => item.visible)
    .map((item) => (
      <ToastBar key={item.id} toast={item} style={{ opacity: 1, animation: 'none' }} />
    ))
  return (
    <DialogNoticeContext.Provider value={{ register: setInDialog, notices }}>
      <InputNoticeContext.Provider value={{ register: setInInputs, notices: inputNotice }}>
        {children}
      </InputNoticeContext.Provider>
      <div
        data-rht-toaster=""
        // `--toast-bottom` / `--toast-right` let a page with chrome at an edge
        // (the phone tab bar, an open edit panel) keep toasts clear of it.
        className="!right-[var(--toast-right,1rem)] !bottom-[var(--toast-bottom,max(1rem,env(safe-area-inset-bottom)))] max-sm:!left-2 max-sm:!right-2"
        style={{
          position: 'fixed',
          // Above dialogs, selects and tooltips (which sit at 99999): a toast the
          // user cannot see is a toast that never happened.
          zIndex: 100000,
          inset: '1rem',
          pointerEvents: 'none',
        }}
        onMouseEnter={() => {
          hovered.current = true
          sync()
        }}
        onMouseLeave={() => {
          hovered.current = false
          sync()
        }}
        onFocus={() => {
          focused.current = true
          sync()
        }}
        onBlur={(event: FocusEvent<HTMLDivElement>) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
          focused.current = false
          sync()
        }}
      >
        {toasts.map((item) => {
          if (
            routed.includes(item) ||
            inputUndo === item ||
            (inInputs && !item.visible && item.className?.includes('ui-input-notice'))
          )
            return null
          const offset = calculateOffset(item, { reverseOrder: false, gutter: GUTTER })
          const style: CSSProperties = {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            justifyContent: 'flex-end',
            transform: `translateY(${-offset}px)`,
            transition: reduced ? undefined : 'transform 230ms cubic-bezier(.21,1.02,.73,1)',
            zIndex: item.visible ? 9999 : undefined,
          }
          return (
            <ToastSlot key={item.id} id={item.id} style={style} onHeight={updateHeight}>
              {item.type === 'custom' ? (
                resolveValue(item.message, item)
              ) : (
                <ToastBar toast={item} position="bottom-right" />
              )}
            </ToastSlot>
          )
        })}
      </div>
    </DialogNoticeContext.Provider>
  )
}

/** One toast's positioned slot; reports its height to the stack. */
function ToastSlot({
  id,
  style,
  onHeight,
  children,
}: {
  id: string
  style: CSSProperties
  onHeight: (id: string, height: number) => void
  children: ReactNode
}) {
  // Stable per toast: an inline ref would re-measure (and re-render) forever.
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return
      const measure = () => onHeight(id, element.getBoundingClientRect().height)
      measure()
      // Rotation and font changes can wrap a message without changing its
      // text. Keep stacked actions clear of one another in that case too.
      const observer = new ResizeObserver(measure)
      observer.observe(element)
      return () => observer.disconnect()
    },
    [id, onHeight]
  )
  return (
    <div ref={ref} className="[&>*]:pointer-events-auto" style={style}>
      {children}
    </div>
  )
}

export { toast } from 'react-hot-toast'
