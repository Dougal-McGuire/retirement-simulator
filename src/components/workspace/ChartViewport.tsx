'use client'

import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { revealWorkspaceRegion } from './workspaceNav'
import './chart-viewport.css'

type CloseAction = () => void

const ChartContext = createContext<{
  expanded: boolean
  title: string
  toggle: () => void
  leave: (after: CloseAction) => void
} | null>(null)

export function useChartExpanded() {
  return useContext(ChartContext)?.expanded ?? false
}

/** A link to the ledger leaves a large chart before moving focus. */
export function useChartNavigation() {
  const view = useContext(ChartContext)
  return (go: CloseAction) => {
    if (view?.expanded) view.leave(go)
    else go()
  }
}

export function ChartSizeButton({ chart }: { chart: 'fan' | 'corridor' }) {
  const view = useContext(ChartContext)
  const t = useTranslations('simulationCompact.chart')
  if (!view) return null
  const Icon = view.expanded ? Minimize2 : Maximize2
  const name = view.expanded ? t('collapseChart') : t('expandChart', { name: view.title })
  return (
    <button
      type="button"
      className="ws-icon-button ws-chart-size"
      data-testid={`${chart}-expand`}
      title={name}
      aria-label={name}
      aria-haspopup={view.expanded ? undefined : 'dialog'}
      onClick={view.toggle}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  )
}

/**
 * The caller owns the age, view and scale in both sizes. Mount one copy
 * at a time, keeping its place in the document while the dialog is open.
 * Expansion works in touch browsers without a Fullscreen API or permission.
 */
export function ChartViewport({ title, children }: { title: string; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const next = useRef<CloseAction | null>(null)
  const [height, setHeight] = useState<number | null>(null)
  const expanded = height !== null
  const close = () => setHeight(null)
  const toggle = () => {
    if (expanded) close()
    else if (place.current) setHeight(place.current.getBoundingClientRect().height)
  }
  const leave = (after: CloseAction) => {
    next.current = after
    close()
  }
  return (
    <ChartContext.Provider value={{ expanded, title, toggle, leave }}>
      <div ref={place} className="ws-chart-slot" style={expanded ? { height } : undefined}>
        {expanded ? (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) close()
            }}
          >
            <DialogContent
              className="ws-chart-dialog translate-x-0 translate-y-0"
              data-testid="expanded-chart"
              ref={panel}
              aria-describedby={undefined}
              showCloseButton={false}
              onOpenAutoFocus={(event) => {
                event.preventDefault()
                panel.current
                  ?.querySelector<HTMLButtonElement>('.ws-chart-size')
                  ?.focus({ preventScroll: true })
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                const follow = next.current
                next.current = null
                if (follow) {
                  follow()
                  return
                }
                const button = place.current?.querySelector<HTMLButtonElement>('.ws-chart-size')
                if (!button) return
                button.focus({ preventScroll: true })
                revealWorkspaceRegion(button)
              }}
              onEscapeKeyDown={(event) => {
                // Escape belongs to the active child first. Radix listens
                // in the capture phase before its key handler can run.
                if (
                  panel.current?.querySelector(
                    '.ws-popover[data-open], .ws-corridor-sale[open]:focus-within'
                  )
                )
                  event.preventDefault()
              }}
            >
              <DialogTitle className="sr-only">{title}</DialogTitle>
              {children}
            </DialogContent>
          </Dialog>
        ) : (
          children
        )}
      </div>
    </ChartContext.Provider>
  )
}
