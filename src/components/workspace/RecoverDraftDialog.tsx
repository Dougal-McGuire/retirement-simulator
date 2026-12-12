'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import { buildDraftChanges } from '@/lib/simulation/draftChanges'
import type { RecoveryConflict } from '@/lib/simulation/draftRecovery'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useChangeLabel } from './useDraftChanges'
import { useSettingValues } from './useSettingValues'
import './recover.css'

type Props = {
  current: SimulationParams
  earlier: SimulationParams
  automatic: SimulationParams
  conflicts: RecoveryConflict[]
  apply: (choices: ReadonlySet<string>) => void
  cancel: () => void
}

function Choice({
  label,
  rows,
  selected,
  onChoose,
  name,
}: {
  label: string
  rows: string[]
  selected: boolean
  onChoose: () => void
  name: string
}) {
  return (
    <label className="recover-choice" data-active={selected}>
      <input type="radio" name={name} checked={selected} onChange={onChoose} />
      <span>
        <span>{label}</span>
        {rows.map((row, index) => (
          <span className="recover-value" key={index}>
            {row}
          </span>
        ))}
      </span>
    </label>
  )
}

export function RecoverDraftDialog({
  current,
  earlier,
  automatic,
  conflicts,
  apply,
  cancel,
}: Props) {
  const t = useTranslations('workspace.recover')
  const prefix = useId()
  const values = useSettingValues()
  const changes = buildDraftChanges(current, automatic)
  const label = useChangeLabel()
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  // Reconsider fresh values rather than carrying a choice over to new inputs.
  const [seen, setSeen] = useState(current)
  if (current !== seen) {
    setSeen(current)
    setPicked(new Set())
  }
  function choose(id: string, takeEarlier: boolean) {
    const next = new Set(picked)
    if (takeEarlier) next.add(id)
    else next.delete(id)
    setPicked(next)
  }
  function describe(conflict: RecoveryConflict) {
    if (conflict.type === 'flow') {
      const { from, to } = conflict
      return {
        label: values.name(to ?? from!),
        now: values.flow(to, from, current),
        prior: values.flow(from, to, earlier),
      }
    }
    const { changes } = conflict
    const single = changes.length === 1
    const rows = (side: 'from' | 'to') =>
      changes.map((change) => {
        const content = values.field(change, change[side])
        return single ? content : `${values.fieldLabel(change)} · ${content}`
      })
    return {
      label: single
        ? values.fieldLabel(changes[0])
        : t(conflict.id === 'timeline' ? 'timeline' : 'portfolio'),
      now: rows('to'),
      prior: rows('from'),
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) cancel()
      }}
    >
      <DialogContent
        data-testid="recover-draft-dialog"
        className="recover-dialog"
        showCloseButton={false}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <div className="recover-list">
          {conflicts.map((conflict) => {
            const { id } = conflict
            const row = describe(conflict)
            return (
              <fieldset key={id} data-recovery={id}>
                <legend>{row.label}</legend>
                <div className="recover-pair">
                  <Choice
                    label={t('current')}
                    rows={row.now}
                    name={prefix + id}
                    selected={!picked.has(id)}
                    onChoose={() => choose(id, false)}
                  />
                  <Choice
                    label={t('earlier')}
                    rows={row.prior}
                    name={prefix + id}
                    selected={picked.has(id)}
                    onChoose={() => choose(id, true)}
                  />
                </div>
              </fieldset>
            )
          })}
          {changes.length > 0 && (
            <div className="recover-more">
              <h3>{t('more')}</h3>
              <ul>
                {changes.map((change) => (
                  <li key={change.id}>{label(change)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="recover-actions">
          <button type="button" className="workspace-button" onClick={cancel}>
            {t('cancel')}
          </button>
          <button
            type="button"
            data-testid="recover-apply"
            className="workspace-button workspace-button-primary"
            onClick={() => apply(picked)}
          >
            {t('apply')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
