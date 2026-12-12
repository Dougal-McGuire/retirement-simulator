'use client'

import { useSyncExternalStore } from 'react'

/**
 * How the control column presents:
 *
 * - `docked` (≥1180): a permanent pane beside the result canvas;
 * - `drawer` (761–1179): beside the canvas, below the dock,
 *   with no scrim — it folds away and back;
 * - `sheet` (≤760): the page's second mode, "Eingaben", in place of the canvas.
 */
export type PanelMode = 'docked' | 'drawer' | 'sheet'

/** From here the canvas and the column sit side by side (R1). */
export const DOCKED_MIN_WIDTH = 1180
/** From here the drawer starts unfolded. */
export const DRAWER_OPEN_MIN_WIDTH = 1000
/** Up to here the page is the phone layout (two modes, bottom bar). */
export const PHONE_MAX_WIDTH = 760

// Keep layout and keyboard/focus behavior in sync with the frame's
// container queries, including browsers with non-overlay scrollbars.
export function workspaceWidth(): number {
  return document.documentElement.clientWidth
}

function read(): PanelMode {
  const width = workspaceWidth()
  if (width >= DOCKED_MIN_WIDTH) return 'docked'
  return width > PHONE_MAX_WIDTH ? 'drawer' : 'sheet'
}

function subscribe(onChange: () => void) {
  // The full-width bar follows the layout viewport (including scrollbar
  // changes) but keeps its height when a tall chart gives way to a shorter
  // loading view. Observing the root also delivered those height changes
  // during WebKit's chart resize cycle.
  const bar = document.querySelector('.ws-page > .ws-bar')
  if (!bar || typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', onChange)
    return () => window.removeEventListener('resize', onChange)
  }
  // Move section links outside the observer's delivery cycle.
  let frame = 0
  let mode = read()
  const observer = new ResizeObserver(() => {
    if (frame || read() === mode) return
    frame = window.requestAnimationFrame(() => {
      frame = 0
      mode = read()
      onChange()
    })
  })
  observer.observe(bar, { box: 'border-box' })
  return () => {
    observer.disconnect()
    if (frame) window.cancelAnimationFrame(frame)
  }
}

/**
 * The column's presentation at the current width. The server renders
 * `docked`; the client corrects it right after hydration.
 */
export function usePanelMode(): PanelMode {
  return useSyncExternalStore(subscribe, read, () => 'docked')
}
