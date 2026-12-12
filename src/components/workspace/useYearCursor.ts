'use client'

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

/** One interaction model in asset lines, comparisons and booked cash flows.
 * Moving a mouse previews. A click, a completed scrub or a key commits. */
export function useYearCursor(
  ages: readonly number[],
  selectedAge: number | null,
  retirementAge: number,
  setSelection: (age: number | null) => void,
  alignment: 'points' | 'bars' = 'points'
) {
  const pointer = useRef<number | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)

  const last = ages.length - 1
  const clamp = (i: number) => Math.max(0, Math.min(last, i))
  const picked = selectedAge === null ? -1 : ages.indexOf(selectedAge)
  const index = clamp(drag ?? (picked >= 0 ? picked : retirementAge - ages[0]))
  const age = ages[index]
  const canFollow = ages.includes(retirementAge)
  const position = (event: PointerEvent<HTMLDivElement>) => {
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
    preview,
    cancel,
    setSelection,
    last,
    events: {
      onKeyDown: move,
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (!event.isPrimary || event.button !== 0) return
        pointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        setHover(null)
        setDrag(position(event))
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        if (pointer.current === event.pointerId) setDrag(position(event))
        else if (event.pointerType === 'mouse') setHover(position(event))
      },
      onPointerUp(event: PointerEvent<HTMLDivElement>) {
        if (pointer.current !== event.pointerId) return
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
