'use client'

import { useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useWorkspaceUiStore } from '@/components/workspace/useWorkspaceUiStore'

/** Near the end of a short comparison several headings share the same
 * scroll offset. A direct jump distinguishes them until the reader scrolls. */
export function rememberComparisonJump(heading: string) {
  const { comparison } = useWorkspaceUiStore.getState()
  if (!comparison) return
  const jump = heading === 'compare-title' ? undefined : { heading, scrollY: window.scrollY }
  useWorkspaceUiStore.setState({ comparison: { ...comparison, jump, place: undefined } })
}

/** Capture the section at the top of the reading area. Pixel offsets move
 * when labels reflow and the rows arrive one plan at a time. */
export function translateComparison(navigate: () => void) {
  const { comparison } = useWorkspaceUiStore.getState()
  if (comparison) {
    const edge = document.querySelector('.compare-header')?.getBoundingClientRect().bottom
    const bottom = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1
    const { jump } = comparison
    const target =
      jump && Math.abs(jump.scrollY - window.scrollY) <= 1
        ? document.getElementById(jump.heading)
        : null
    const rect = target?.getBoundingClientRect()
    const visible = rect && edge !== undefined && rect.top >= edge - 1 && rect.top < innerHeight
    const heading = visible
      ? target
      : edge !== undefined && window.scrollY > 1
        ? Array.from(document.querySelectorAll<HTMLElement>('.compare-body h3[id]'))
            .reverse()
            .find((node) => bottom || node.getBoundingClientRect().top <= edge + 48)
        : undefined
    const place = heading
      ? { heading: heading.id, language: document.documentElement.lang }
      : undefined
    useWorkspaceUiStore.setState({ comparison: { ...comparison, jump: undefined, place } })
  }
  navigate()
}

/** Restore only after the chart and spending section have a stable
 * position. Respect anyone who already started reading somewhere else. */
export function useComparisonPlace(calculating: boolean, jump: (id: string) => void) {
  const locale = useLocale()
  useEffect(() => {
    if (calculating) return
    const { place } = useWorkspaceUiStore.getState().comparison ?? {}
    if (!place || place.language === locale) return
    const frame = requestAnimationFrame(() => {
      const { comparison } = useWorkspaceUiStore.getState()
      if (!comparison || comparison.place !== place) return
      useWorkspaceUiStore.setState({ comparison: { ...comparison, place: undefined } })
      if (document.activeElement?.id === 'compare-title' && window.scrollY <= 1) jump(place.heading)
    })
    return () => cancelAnimationFrame(frame)
  }, [calculating, jump, locale])
}
