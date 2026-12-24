'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { FileText } from 'lucide-react'
import { useAuthEnabled } from '@/components/auth/AuthProvider'
import { importAvailable } from '@/lib/pensionImport/client'
import type { ImportPlan } from '@/lib/pensionImport/proposal'
import type { CashFlow } from '@/types'

const PensionImportDialog = dynamic(
  () => import('./PensionImportDialog').then((module) => module.PensionImportDialog),
  { ssr: false }
)

interface PensionImportButtonProps {
  plan: ImportPlan
  /** Settles an entry that is still being edited, then goes on. */
  onOpen: (proceed: () => void) => void
  onImport: (flows: CashFlow[]) => void
}

function ImportButton({ plan, onOpen, onImport }: PensionImportButtonProps) {
  const t = useTranslations('pensionImport')
  const { status } = useSession()
  const [available, setAvailable] = useState(false)
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let current = true
    void importAvailable().then((value) => {
      if (current) setAvailable(value)
    })
    return () => {
      current = false
    }
  }, [])

  if (!available || status === 'loading') return null
  return (
    <>
      <button
        ref={button}
        type="button"
        className="ws-flows-add"
        data-testid="pension-import-open"
        onClick={() => onOpen(() => setOpen(true))}
      >
        <FileText className="h-4 w-4" aria-hidden="true" />
        {t('open')}
        <span className="pension-import-beta">{t('beta')}</span>
      </button>
      {open && (
        <PensionImportDialog
          signedIn={status === 'authenticated'}
          plan={plan}
          returnFocusRef={button}
          onClose={() => setOpen(false)}
          onImport={onImport}
        />
      )}
    </>
  )
}

/** Hidden wherever sign-in or the reading service is not configured. */
export function PensionImportButton(props: PensionImportButtonProps) {
  return useAuthEnabled() ? <ImportButton {...props} /> : null
}
