'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ListChecks } from 'lucide-react'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { lazyComponent, preloadOnIntent } from '@/components/lazy/lazyComponent'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { useActivePlanId } from '@/lib/stores/simulationStore'
import { useBudgetEditor } from '../useBudgetEditor'
import { revealWorkspaceRegion } from '../workspaceNav'
import { SpendingPendingDialog, type PendingSpending } from './SpendingPendingDialog'

function Loading() {
  const t = useTranslations('workspace.levers.combine')
  return (
    <p role="status" className="ws-combine-loading">
      {t('calculating')}
    </p>
  )
}

const Comparison = lazyComponent(
  () => import('./CombinedImpact').then((m) => m.CombinedImpact),
  Loading
)
const intent = preloadOnIntent(Comparison.preload)

interface Request {
  source: HTMLButtonElement
  planId: string
}

/** The trigger stays available while the individual rows are being ranked.
 * Only opening this preview schedules a run for the checked combination. */
export function TryTogether() {
  const t = useTranslations('workspace.levers.combine')
  const active = useActivePlanId()
  const editor = useBudgetEditor()
  const title = useRef<HTMLHeadingElement>(null)
  const [pending, setPending] = useState<PendingSpending | null>(null)
  const [request, setRequest] = useState<Request | null>(null)
  if (pending && (pending.planId !== active || !editor.field)) setPending(null)
  if (request && request.planId !== active) setRequest(null)
  const close = () => setRequest(null)
  function start(source: HTMLButtonElement) {
    if (!editor.commitAmount()) return
    const item = editor.pendingItem()
    if (item) {
      if (!item.flow) {
        editor.commit()
        return
      }
      setPending({ name: item.name, flow: item.flow, planId: active, source })
      return
    }
    setRequest({ source, planId: active })
  }

  return (
    <>
      <button
        type="button"
        className="ws-levers-button ws-combine-trigger"
        data-testid="combine-levers"
        aria-haspopup="dialog"
        {...intent}
        onMouseDown={editor.keepAmountFocus}
        onClick={(event) => start(event.currentTarget)}
      >
        <ListChecks size={17} aria-hidden="true" />
        {t('open')}
      </button>
      {pending && (
        <SpendingPendingDialog
          purpose="trial"
          request={pending}
          close={() => setPending(null)}
          apply={() => setRequest({ source: pending.source, planId: pending.planId })}
          heading={title}
        />
      )}
      {request && (
        <Dialog
          open
          onOpenChange={(show) => {
            if (!show) close()
          }}
        >
          <DialogContent
            className="ws-combination bg-card"
            data-testid="combined-impact"
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              title.current?.focus({ preventScroll: true })
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              const { source } = request
              if (source.isConnected && !source.closest('[inert]')) {
                source.focus({ preventScroll: true })
                revealWorkspaceRegion(source)
              }
            }}
          >
            <DialogHeader>
              <DialogTitle ref={title} tabIndex={-1}>
                {t('title')}
              </DialogTitle>
              <DialogDescription>{t('intro')}</DialogDescription>
            </DialogHeader>
            <SectionBoundary name="combined-impact">
              <Comparison source={request.source} close={close} />
            </SectionBoundary>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
