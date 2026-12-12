'use client'

import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { leaveFlowEditor, type FlowEditorGuard } from '@/components/forms/fields/flowEditorGuard'
import { AuthMenu } from '@/components/auth/AuthMenu'
import { LocaleSwitcher } from '@/components/navigation/LocaleSwitcher'
import { AppearanceSwitch } from '@/components/navigation/AppearanceSwitch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import './settings.css'

export function WorkspaceBrand() {
  const t = useTranslations('workspace')
  return <div className="workspace-brand">{t('brand')}</div>
}

interface SettingsProps {
  title: string
  description: string
  guard: FlowEditorGuard | null
  onPending: () => void
  report?: ReactNode
  children?: ReactNode
}

/** The language, appearance and account controls are in the same place in
 * setup and the workspace. A pending item belongs to the page underneath. */
export function WorkspaceSettings({
  title,
  description,
  guard,
  onPending,
  report,
  children,
}: SettingsProps) {
  return (
    <DialogContent
      className="workspace-settings"
      onOpenAutoFocus={(event) => {
        // PDF is first on phones. Otherwise focus the selected language.
        const root = event.currentTarget as HTMLElement
        const target = Array.from(
          root.querySelectorAll<HTMLButtonElement>(
            '.workspace-menu-report button:enabled, .workspace-language button[aria-pressed=true]'
          )
        ).find((node) => node.getClientRects().length > 0)
        if (!target) return
        event.preventDefault()
        target.focus({ preventScroll: true })
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
      </DialogHeader>
      <div className="workspace-settings-body">
        {report && <div className="workspace-menu-report">{report}</div>}
        <LocaleSwitcher
          choices
          beforeChange={(navigate) => {
            if (!guard?.current?.pendingName()) return navigate()
            onPending()
            leaveFlowEditor(guard, navigate, 'language')
          }}
        />
        <AppearanceSwitch showLabel className="workspace-appearance" />
        <div className="workspace-account">
          <AuthMenu />
        </div>
        {children}
      </div>
    </DialogContent>
  )
}

export function WorkspaceAccountMenu({
  testId = 'workspace-account-menu',
  guard,
}: {
  testId?: string
  guard: FlowEditorGuard
}) {
  const [open, setOpen] = useState(false)
  const tools = useTranslations('simulationCompact.tools')
  const t = useTranslations('setup.shell')
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="workspace-button" data-testid={testId}>
          {tools('button')}
        </button>
      </DialogTrigger>
      <WorkspaceSettings
        title={t('menuTitle')}
        description={t('menuDescription')}
        guard={guard}
        onPending={() => setOpen(false)}
      />
    </Dialog>
  )
}
