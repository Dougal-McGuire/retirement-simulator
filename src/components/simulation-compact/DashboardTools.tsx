'use client'

import { useContext, useState } from 'react'
import { useTranslations } from 'next-intl'
import { WorkspaceSettings } from '@/components/workspace/WorkspaceShell'
import { GenerateReportButton } from '@/components/GenerateReportButton'
import { MethodologyDialog } from '@/components/workspace/MethodologyDialog'
import { FlowGuardContext } from '@/components/forms/fields/flowEditorGuard'
import { useWorkspace } from '@/components/workspace/WorkspaceProvider'
import { translateComparison } from './comparisonPlace'
import { formatDeployTimestamp, getAppVersionInfo } from '@/lib/version'
import { Dialog, DialogTrigger } from '@/components/ui/dialog'

/**
 * The workspace "Menü": language, account and appearance. The nominal /
 * today's-€ switch and the PDF export have their own places in the bar; on
 * phones, where the bar keeps to the plan menu, the € switch and this
 * button, the PDF export is the first item here. Plan management lives in
 * the plan menu's "Manage plans …" dialog, the guided setup at the foot of
 * the control column.
 */
export function DashboardTools() {
  const [open, setOpen] = useState(false)
  const guard = useContext(FlowGuardContext)
  const { openEditor, mode } = useWorkspace()
  const t = useTranslations('simulationCompact.tools')
  const versionInfo = getAppVersionInfo()
  const deployedLabel = formatDeployTimestamp(versionInfo.deployedAt)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="ds-btn ds-btn--outline ds-btn--sm min-h-11 shrink-0"
          data-testid="dashboard-tools"
        >
          {t('button')}
        </button>
      </DialogTrigger>
      <WorkspaceSettings
        title={t('title')}
        description={t('description')}
        guard={guard}
        onLanguageRequest={mode === 'compare' ? translateComparison : undefined}
        onDismiss={() => setOpen(false)}
        onShowItem={() => {
          // Cancel and validation errors need a visible field to return to
          // even when the reader left Inputs on a phone.
          openEditor({ panel: 'flows' })
        }}
        report={(closeThen) => (
          <GenerateReportButton size="sm" variant="outline" closeMenu={closeThen} />
        )}
      >
        <MethodologyDialog
          triggerClassName="ds-btn ds-btn--outline ds-btn--sm self-start inline-flex items-center gap-2"
          testId="menu-methodology-trigger"
          showIcon
        />
        <details className="workspace-shortcuts" data-testid="keyboard-shortcuts">
          <summary>{t('shortcuts.title')}</summary>
          <dl className="workspace-shortcuts-list">
            <div>
              <dt>
                <kbd className="workspace-kbd">{t('shortcuts.modifier')}</kbd>
                {' + '}
                <kbd className="workspace-kbd">S</kbd>
              </dt>
              <dd>{t('shortcuts.save')}</dd>
            </div>
            <div>
              <dt>
                <kbd className="workspace-kbd">{t('shortcuts.modifier')}</kbd>
                {' + '}
                <kbd className="workspace-kbd">Z</kbd>
              </dt>
              <dd>{t('shortcuts.undo')}</dd>
            </div>
            <div>
              <dt>
                <kbd className="workspace-kbd">F2</kbd>
              </dt>
              <dd>{t('shortcuts.rename')}</dd>
            </div>
            <div>
              <dt>
                <kbd className="workspace-kbd">F6</kbd>
              </dt>
              <dd>{t('shortcuts.switchPane')}</dd>
            </div>
            <div>
              <dt>
                <kbd className="workspace-kbd">R</kbd>
              </dt>
              <dd>{t('shortcuts.recalculate')}</dd>
            </div>
            <div>
              <dt>
                <kbd className="workspace-kbd">Esc</kbd>
              </dt>
              <dd>{t('shortcuts.escape')}</dd>
            </div>
          </dl>
        </details>
        <p className="workspace-version-meta" data-testid="app-version-info">
          <span>
            {t('version.label')}{' '}
            <code className="workspace-version-code">{versionInfo.version}</code>
            <span aria-hidden="true">·</span>
            <code
              className="workspace-version-code"
              data-testid="app-version-commit"
              title={versionInfo.commit || undefined}
            >
              {versionInfo.shortCommit || t('version.unknownCommit')}
            </code>
          </span>
          {deployedLabel && (
            <time
              dateTime={versionInfo.deployedAt}
              title={versionInfo.deployedAt}
              data-testid="app-version-date"
              suppressHydrationWarning
            >
              {t('version.deployed', { date: deployedLabel })}
            </time>
          )}
        </p>
      </WorkspaceSettings>
    </Dialog>
  )
}
