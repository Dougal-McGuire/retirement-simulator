'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Shared visual language for the simulation dashboard charts.
 *
 * All colors are read from the interface tokens in `src/app/interface.css`
 * (`--ink-rgb`, `--accent-rgb`, `--viz-*`, `--white` = paper) so the charts
 * re-skin with the light and dark colour schemes without hard-coding palette
 * values.
 */

/** rgb(var(<token>) / alpha) helper for theme-aware translucent colors. */
export const withAlpha = (rgbToken: string, alpha: number) => `rgb(var(${rgbToken}) / ${alpha})`

type SwatchKind = 'line' | 'band' | 'dash'

export function LegendSwatch({ kind, color }: { kind: SwatchKind; color: string }) {
  if (kind === 'band') {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-3 w-3.5 shrink-0 rounded-[2px]"
        style={{ backgroundColor: color }}
      />
    )
  }
  if (kind === 'dash') {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-0 w-4 shrink-0 border-t-2 border-dashed"
        style={{ borderColor: color }}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="inline-block h-[3px] w-4 shrink-0 rounded-sm"
      style={{ backgroundColor: color }}
    />
  )
}

export interface TooltipRow {
  key: string
  label: string
  value: string
  kind?: SwatchKind
  color?: string
  emphasis?: boolean
  dividerAbove?: boolean
}

export function ChartTooltipCard({
  title,
  rows,
  footer,
}: {
  title: string
  rows: TooltipRow[]
  footer?: ReactNode
}) {
  return (
    <div className="rounded-sm pointer-events-none min-w-[12.5rem] border border-border bg-card/95 px-3.5 py-3 shadow-sm backdrop-blur-sm">
      <div className="mb-2 border-b border-ink/15 pb-1.5 text-[0.66rem] font-extrabold   text-ink">
        {title}
      </div>
      <dl className="m-0 space-y-1">
        {rows.map((row) => (
          <div
            key={row.key}
            className={cn(
              'flex items-center justify-between gap-6',
              row.dividerAbove && 'mt-1.5 border-t border-ink/15 pt-1.5'
            )}
          >
            <dt className="flex items-center gap-2 text-[0.66rem] font-medium text-muted-foreground">
              {row.color && <LegendSwatch kind={row.kind ?? 'line'} color={row.color} />}
              {row.label}
            </dt>
            <dd
              className={cn(
                'm-0 text-right text-[0.7rem] tabular-nums',
                row.emphasis ? 'font-extrabold text-ink' : 'font-semibold text-foreground/80'
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {footer && (
        <div className="mt-2 border-t border-ink/15 pt-1.5 text-[0.6rem] font-medium text-muted-foreground">
          {footer}
        </div>
      )}
    </div>
  )
}
