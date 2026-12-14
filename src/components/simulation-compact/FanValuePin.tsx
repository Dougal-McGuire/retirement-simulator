'use client'

import { useEffect, useState, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import { useWorkspaceUiStore } from '@/components/workspace/useWorkspaceUiStore'
import { FAN_H, type FanGeometry } from './fanGeometry'

/** In a short viewport the plot can be visible without its reader. Show
 * that same value beside the cursor, also while scrubbing. The slider
 * already announces the amount, so keep this duplicate out of the tree. */
export function FanValuePin({
  amount,
  geometry,
  age,
  median,
  dragging,
  preview,
}: {
  amount: RefObject<HTMLElement | null>
  geometry: FanGeometry
  age: number
  median: number
  dragging: boolean
  preview: boolean
}) {
  const t = useTranslations('workspace.year')
  const money = useMoney()
  const bottom = useWorkspaceUiStore((state) => state.bottomInset)
  const [clipped, setClipped] = useState(false)
  useEffect(() => {
    const el = amount.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const inset = el.closest('[role="dialog"]') ? 0 : bottom
    const watcher = new IntersectionObserver(
      ([entry]) => setClipped(entry.intersectionRatio < 0.98),
      {
        rootMargin: `0px 0px -${inset}px 0px`,
        threshold: 0.98,
      }
    )
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [amount, bottom])

  if (preview || (!clipped && !dragging)) return null
  const y = geometry.y(median) / FAN_H
  const x = geometry.agePct(age)
  const full = money.full(median)
  return (
    <span className="ws-fan-pin">
      <span
        data-testid="fan-median-pin"
        aria-hidden="true"
        data-side={parseFloat(x) > 50 ? 'before' : 'after'}
        style={{
          left: x,
          top: `clamp(76px, calc(${100 * y}% ${y > 0.72 ? '- 52px' : '+ 12px'}), 100% - 44px)`,
        }}
      >
        <span>{t('mediansAt', { age })}</span>
        <strong>{full.length > 12 ? money.compact(median) : full}</strong>
      </span>
    </span>
  )
}
