'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

// WebKit can repeat the last compatibility mouse position after a tap
// or a scroll. In WebKit movementX/Y can be zero even for a real move.
// The mousemove which follows pointermove lets the next event compare
// screen positions. One passive listener serves all mounted year readers.
let readers = 0
let mouse: { x: number; y: number } | undefined
function rememberMouse(event: MouseEvent) {
  mouse = { x: event.clientX, y: event.clientY }
}
function trackMouse() {
  if (++readers === 1)
    document.addEventListener('mousemove', rememberMouse, { capture: true, passive: true })
  return () => {
    if (--readers === 0) {
      document.removeEventListener('mousemove', rememberMouse, true)
      mouse = undefined
    }
  }
}

/** One interaction model in asset lines, comparisons and booked cash flows.
 * Moving a mouse previews. A click, a completed scrub or a key commits. */
export function useYearCursor(
  ages: readonly number[],
  selectedAge: number | null,
  retirementAge: number,
  setSelection: (age: number | null) => void,
  alignment: 'points' | 'bars' = 'points'
) {
  const pointer = useRef<{ id: number; x: number; marker: number | null } | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(trackMouse, [])
  const previewing = hover !== null
  useEffect(() => {
    if (!previewing) return
    const clear = () => setHover(null)
    document.addEventListener('scroll', clear, true)
    document.addEventListener('pointerdown', clear, true)
    window.addEventListener('blur', clear)
    return () => {
      document.removeEventListener('scroll', clear, true)
      document.removeEventListener('pointerdown', clear, true)
      window.removeEventListener('blur', clear)
    }
  }, [previewing])

  const last = ages.length - 1
  const clamp = (i: number) => Math.max(0, Math.min(last, i))
  const picked = selectedAge === null ? -1 : ages.indexOf(selectedAge)
  const index = clamp(drag ?? (picked >= 0 ? picked : retirementAge - ages[0]))
  const age = ages[index]
  const canFollow = ages.includes(retirementAge)
  // Labels sit to one side of their line and may span a decade on a
  // phone. Keep the labelled age through pointer capture for a tap, then
  // hand control back to the axis as soon as the user starts scrubbing.
  const markerAt = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target
    if (!(target instanceof HTMLElement) || !target.dataset.targetAge) return null
    const i = ages.indexOf(Number(target.dataset.targetAge))
    return i < 0 ? null : i
  }
  const position = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = pointer.current
    if (gesture?.id === event.pointerId && gesture.marker !== null) {
      if (Math.abs(event.clientX - gesture.x) < 6) return clamp(gesture.marker)
      gesture.marker = null
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const fraction = (event.clientX - rect.left) / Math.max(1, rect.width)
    return clamp(
      alignment === 'bars' ? Math.floor(fraction * ages.length) : Math.round(fraction * last)
    )
  }

  function cancel() {
    pointer.current = null
    setDrag(null)
    setHover(null)
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const to: Record<string, number> = {
      Home: 0,
      End: last,
      PageUp: index + 5,
      PageDown: index - 5,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
    }
    const next = to[event.key]
    if (typeof next !== 'number') return
    event.preventDefault()
    cancel()
    setSelection(ages[clamp(next)])
  }

  const preview = hover === null ? null : clamp(hover)
  const cursor = preview ?? index
  return {
    ages,
    age,
    index,
    retirementAge,
    picked,
    canFollow,
    cursor,
    dragging: drag !== null,
    preview,
    cancel,
    setSelection,
    last,
    events: {
      onKeyDown: move,
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (!event.isPrimary || event.button !== 0) return
        pointer.current = { id: event.pointerId, x: event.clientX, marker: markerAt(event) }
        event.currentTarget.setPointerCapture(event.pointerId)
        setHover(null)
        setDrag(position(event))
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        if (pointer.current?.id === event.pointerId) setDrag(position(event))
        else if (event.pointerType === 'mouse') {
          if (mouse?.x === event.clientX && mouse.y === event.clientY) return
          setHover(markerAt(event) ?? position(event))
        }
      },
      onPointerUp(event: PointerEvent<HTMLDivElement>) {
        if (pointer.current?.id !== event.pointerId) return
        // Vertical page pans cancel the pointer. Commit only a tap or
        // horizontal scrub and keep it when the finger leaves the screen.
        setSelection(ages[position(event)])
        cancel()
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
      onPointerLeave: () => setHover(null),
    },
  }
}

export type YearCursor = ReturnType<typeof useYearCursor>
