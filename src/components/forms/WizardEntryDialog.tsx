'use client'

import { useRef } from 'react'
import { useTranslations } from 'next-intl'
import { focusSetupField } from './focusSetupField'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/** Text that couldn't be applied belongs to the field, never to the draft.
 * Read it when leaving, after blur has finished validating the last field.
 * Item editors have their own leave decision. */
export function setupCorrections() {
  const inputs = document.querySelectorAll<HTMLInputElement>(
    '#setup-fields input[aria-invalid="true"][data-accepted-value]'
  )
  return Array.from(inputs, (input) => ({
    id: input.id,
    label: input.labels?.[0]?.textContent?.trim() || input.getAttribute('aria-label'),
    entered: input.value.trim(),
    accepted: input.dataset.acceptedValue,
  }))
}

export interface SetupExit {
  entries: ReturnType<typeof setupCorrections>
  destination: 'overview' | 'language'
  proceed: () => void
}

export function WizardEntryDialog({ pending, close }: { pending: SetupExit; close: () => void }) {
  const t = useTranslations('setup.corrections')
  const edit = useRef<HTMLButtonElement>(null)
  const continuing = useRef(false)
  const { entries, destination, proceed } = pending
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        className="setup-entry-dialog"
        data-testid="setup-entries"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          edit.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (continuing.current) {
            proceed()
            return
          }
          const input = document.getElementById(entries[0].id)
          if (input) focusSetupField(input)
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title', { count: entries.length })}</DialogTitle>
          <DialogDescription>{t('message')}</DialogDescription>
        </DialogHeader>
        <div className="setup-entry-list" tabIndex={0} role="region" aria-label={t('list')}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('field')}</th>
                <th scope="col">{t('entered')}</th>
                <th scope="col">{t('accepted')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(({ id, label, entered, accepted }) => (
                <tr key={id} data-testid={`setup-entry-${id}`}>
                  <th scope="row">{label}</th>
                  <td>{entered || t('empty')}</td>
                  <td>{accepted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <Button type="button" ref={edit} data-testid="setup-entries-edit" onClick={close}>
            {t('edit')}
          </Button>
          <Button
            type="button"
            variant="outline"
            data-testid="setup-entries-proceed"
            onClick={() => {
              continuing.current = true
              close()
            }}
          >
            {t(destination)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
