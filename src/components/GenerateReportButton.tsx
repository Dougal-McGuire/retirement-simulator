'use client'

import { createContext, useContext, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/toast'
import { useCheckAssumptions } from '@/components/workspace/useCheckAssumptions'
import { useBudgetEditor } from '@/components/workspace/useBudgetEditor'
import { selectResultsStale } from '@/components/workspace/useRunStatus'
import { downloadReport } from '@/components/workspace/reportDownload'
import { planDisplayName } from '@/lib/plans/planName'
import { isUsableResults } from '@/lib/results/usableResults'
import { useActivePlanId, useSimulationStore } from '@/lib/stores/simulationStore'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { reportErrorKey } from '@/lib/pdf-generator/client/reportFile'
import type { SimulationStore } from '@/types'

function availability(state: SimulationStore) {
  if (!isUsableResults(state.results)) return 'noData'
  return state.isLoading || selectResultsStale(state) ? 'runSimulation' : 'ready'
}

type CloseMenu = (next: () => void) => void

type ReportAction = {
  status: ReturnType<typeof availability>
  busy: boolean
  error: string | null
  keepAmountFocus: (event: MouseEvent) => void
  request: (button: HTMLButtonElement, closeMenu?: CloseMenu) => void
}

const ReportContext = createContext<ReportAction | null>(null)

/** A single export lives above the two triggers. Closing the phone menu or
 * rotating the tablet can't start a duplicate or hide a running job. */
export function ReportProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('report')
  const tPlans = useTranslations('plans')
  const locale = useLocale()
  const displayReal = useDisplayReal()
  const status = useSimulationStore(availability)
  const planId = useActivePlanId()
  const { refused, check } = useCheckAssumptions()
  const { field, commit, commitAmount, keepAmountFocus, pendingItem } = useBudgetEditor()
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ name: string; planId: string } | null>(null)
  const invoker = useRef<HTMLButtonElement | null>(null)
  const focusEditor = useRef(false)

  if (pending && (pending.planId !== planId || !field)) setPending(null)

  async function generate() {
    if (inFlight.current) return
    const snapshot = useSimulationStore.getState()
    const active = snapshot.plans.find((plan) => plan.id === snapshot.activePlanId)
    const planName = active ? planDisplayName(active, tPlans) : undefined
    inFlight.current = true
    setBusy(true)
    setError(null)
    const toastId = toast.loading(t('actions.generating'))
    try {
      await downloadReport({
        snapshot,
        planName,
        locale: locale === 'en' ? 'en' : 'de',
        displayReal,
      })
      toast.success(t('actions.ready'), { id: toastId })
    } catch (cause) {
      // The reader gets a catalog sentence. Keep exception text in the console.
      console.error('PDF generation failed:', cause)
      const message = t(`errors.${reportErrorKey(cause)}`)
      setError(message)
      toast.error(message, { id: toastId })
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function request(button: HTMLButtonElement, closeMenu?: CloseMenu) {
    if (status !== 'ready' || inFlight.current) return
    const proceed: CloseMenu = closeMenu ?? ((next) => next())
    if (refused) {
      proceed(check)
      return
    }
    if (!commitAmount()) return
    const name = pendingItem()?.name
    if (!name) {
      void generate()
      return
    }
    invoker.current = button
    focusEditor.current = false
    proceed(() => setPending({ name, planId }))
  }

  function choose(include: boolean) {
    setPending(null)
    if (include && !commit()) {
      focusEditor.current = true
      return
    }
    void generate()
  }

  return (
    <ReportContext.Provider value={{ status, busy, error, keepAmountFocus, request }}>
      {children}
      {pending && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setPending(null)
          }}
        >
          <DialogContent
            data-testid="report-pending"
            className="max-h-[calc(100dvh-24px)] overflow-y-auto [--ui-control-height:44px] sm:max-w-[36rem]"
            showCloseButton={false}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              if (focusEditor.current) return
              const origin = invoker.current
              const target =
                origin?.isConnected && !origin.disabled && origin.getClientRects().length
                  ? origin
                  : document.querySelector<HTMLElement>('[data-testid="dashboard-tools"]')
              target?.focus({ preventScroll: true })
            }}
          >
            <DialogHeader className="text-left">
              <DialogTitle className="leading-snug">{t('pending.title')}</DialogTitle>
              <DialogDescription className="wrap-anywhere">
                {t('pending.description', { name: pending.name })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="sm:flex-wrap">
              <Button variant="outline" size="sm" onClick={() => setPending(null)}>
                {t('pending.cancel')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-testid="report-current"
                onClick={() => choose(false)}
              >
                {t('pending.current')}
              </Button>
              <Button size="sm" data-testid="report-apply" onClick={() => choose(true)}>
                {t('pending.apply')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </ReportContext.Provider>
  )
}

interface GenerateReportButtonProps {
  variant?: 'default' | 'outline'
  size?: 'sm' | 'default'
  buttonClassName?: string
  children?: ReactNode
  /** Close the phone menu before focusing an issue or asking about a draft. */
  closeMenu?: CloseMenu
}

export function GenerateReportButton({
  variant,
  size,
  buttonClassName,
  children,
  closeMenu,
}: GenerateReportButtonProps) {
  const t = useTranslations('report')
  const action = useContext(ReportContext)
  if (!action) throw new Error('GenerateReportButton needs a ReportProvider')
  const { status, busy, error, request, keepAmountFocus } = action
  const disabled = status !== 'ready' || busy

  return (
    <div className="flex flex-col items-center gap-2">
      <Button
        variant={variant}
        size={size}
        onMouseDown={keepAmountFocus}
        onClick={(event) => request(event.currentTarget, closeMenu)}
        disabled={disabled}
        aria-busy={busy}
        data-testid="generate-report"
        className={buttonClassName}
        title={status !== 'ready' && !busy ? t(`disabled.${status}`) : undefined}
      >
        {busy ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            <span className="flex-1 text-left">{t('actions.generating')}</span>
          </>
        ) : (
          children || (
            <>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('actions.generate')}
            </>
          )
        )}
      </Button>
      {error && (
        <div
          role="alert"
          data-testid="generate-report-error"
          className="max-w-xs text-center text-xs font-semibold text-danger"
        >
          {error}
        </div>
      )}
    </div>
  )
}
