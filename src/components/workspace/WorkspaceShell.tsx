'use client'

import { useRef, useState, type ReactNode } from 'react'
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
  onDismiss: () => void
  onShowItem?: () => void
  onLanguageRequest?: (navigate: () => void) => void
  report?: (closeThen: (next: () => void) => void) => ReactNode
  children?: ReactNode
}

/** The language, appearance and account controls are in the same place in
 * setup and the workspace. A pending item belongs to the page underneath. */
export function WorkspaceSettings({
  title,
  description,
  guard,
  onDismiss,
  onShowItem,
  onLanguageRequest,
  report,
  children,
}: SettingsProps) {
  // A closing dialog restores its trigger asynchronously. Give the next
  // field or dialog focus only once the menu releases it.
  const afterClose = useRef<(() => void) | null>(null)
  function closeThen(next: () => void) {
    afterClose.current = next
    onDismiss()
  }
  return (
    <DialogContent
      className="workspace-settings"
      onCloseAutoFocus={(event) => {
        const next = afterClose.current
        if (!next) return
        afterClose.current = null
        event.preventDefault()
        next()
      }}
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
        {report && <div className="workspace-menu-report">{report(closeThen)}</div>}
        <LocaleSwitcher
          choices
          beforeChange={(navigate) => {
            if (guard?.current?.pendingItem()) {
              closeThen(() => {
                onShowItem?.()
                leaveFlowEditor(guard, navigate, 'language')
              })
            } else if (onLanguageRequest) {
              closeThen(() => onLanguageRequest(navigate))
            } else navigate()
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
  onLanguageRequest,
}: {
  testId?: string
  guard: FlowEditorGuard
  onLanguageRequest?: SettingsProps['onLanguageRequest']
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
        onLanguageRequest={onLanguageRequest}
        onDismiss={() => setOpen(false)}
      />
    </Dialog>
  )
}
