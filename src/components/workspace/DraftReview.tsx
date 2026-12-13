'use client'

import { useId, useMemo, useRef, useState } from 'react'
import { ArrowRight, Pencil } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  useActivePlan,
  useSimulationParams,
  useSimulationStore,
} from '@/lib/stores/simulationStore'
import { planDisplayName } from '@/lib/plans/planName'
import { draftRestoration, type DraftChange } from '@/lib/simulation/draftChanges'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useReviewRow } from './useReviewRow'
import { changeEditTarget } from './changeTarget'
import { useWorkspace } from './WorkspaceProvider'
import { useDraftChanges } from './useDraftChanges'
import { usePlanUndo } from './PlanUndo'
import { ReviewImpact } from './ReviewImpact'
import './draft-review.css'

function Value({
  label,
  rows,
  side,
  id,
}: {
  label: string
  rows: string[]
  side: 'before' | 'after'
  id: string
}) {
  return (
    <span id={id} className={`review-value review-${side}`}>
      <span className="sr-only">{label}</span>
      {rows.map((row, index) => (
        <span key={index}>{row}</span>
      ))}
    </span>
  )
}

type Props = { close: () => void; trigger: HTMLButtonElement | null; initialSelection?: string }

export function DraftReview({ close, trigger, initialSelection }: Props) {
  const t = useTranslations('workspace.review')
  const plans = useTranslations('plans')
  const other = useTranslations('workspace.changes')
  const validation = useTranslations('setup.validation')
  const prefix = useId()
  const { mode, openEditor } = useWorkspace()
  const jump = useRef<DraftChange | null>(null)
  const runWithUndo = usePlanUndo()
  const plan = useActivePlan()
  const draft = useSimulationParams()
  const saved = plan?.params ?? draft
  const changes = useDraftChanges()
  const describe = useReviewRow(saved, draft)
  const list = useRef<HTMLUListElement>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        initialSelection && changes.some((item) => item.id === initialSelection)
          ? [initialSelection]
          : []
      )
  )
  const [seen, setSeen] = useState({ saved, draft, updated: false })
  if (seen.draft !== draft || seen.saved !== saved) {
    setSeen({ saved, draft, updated: true })
    setPicked(new Set())
  }

  const {
    params: preview,
    all,
    losesReturn,
    invalidDate: ages,
  } = useMemo(
    () => draftRestoration(saved, draft, picked, changes),
    [saved, draft, picked, changes]
  )
  const issue = losesReturn ? t('empty') : ages ? `${validation(ages.id)} ${t('ages')}` : null
  const toggle = (id: string) => {
    const next = new Set(picked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next)
  }
  const restore = () => {
    const state = useSimulationStore.getState()
    if (!plan || state.activePlanId !== plan.id || state.params !== draft || issue) return
    const count = Math.max(1, picked.size)
    runWithUndo(
      {
        testId: 'review-restored-toast',
        inInputs: true,
        message: t('done', { count }),
      },
      () => {
        if (all) state.revertPlanDraft()
        else state.updateParams(preview)
      }
    )
    close()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        className="draft-review"
        data-testid="draft-review"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          if (!initialSelection) return
          const checked = list.current?.querySelector<HTMLInputElement>('input:checked')
          if (!checked) return
          event.preventDefault()
          checked.focus({ preventScroll: true })
          checked.closest('.review-row')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (jump.current) {
            openEditor(changeEditTarget(jump.current), trigger)
          } else {
            const fallback = document.querySelector<HTMLElement>(
              '[data-testid="plan-menu-trigger"]'
            )
            const target = trigger?.getClientRects().length ? trigger : fallback
            target?.focus({ preventScroll: true })
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {t('prompt', { name: plan ? planDisplayName(plan, plans) : '' })}
          </DialogDescription>
        </DialogHeader>
        <div className="review-scroll">
          <div className="review-head">
            {changes.length > 1 ? (
              <label className="review-all" title={t(all ? 'none' : 'all')}>
                <input
                  type="checkbox"
                  checked={all}
                  ref={(element) => {
                    if (element) element.indeterminate = picked.size > 0 && !all
                  }}
                  aria-label={t(all ? 'none' : 'all')}
                  data-testid="review-all"
                  onChange={() => setPicked(new Set(all ? [] : changes.map((item) => item.id)))}
                />
                <span>{t(all ? 'none' : 'all')}</span>
              </label>
            ) : (
              <span>{t('field')}</span>
            )}
            <span>{t('saved')}</span>
            <span aria-hidden="true" />
            <span>{t('draft')}</span>
          </div>
          <ul ref={list}>
            {changes.map((change, index) => {
              const description = `${prefix}-row-${index}`
              const row = describe(change)
              const selected = picked.has(change.id)
              const editable = mode === 'plan' && change.type !== 'flowRemoved'
              const label = row.detail ? `${row.name} · ${row.detail}` : row.name
              return (
                <li
                  key={change.id}
                  data-review={change.id}
                  className="review-row"
                  data-selected={selected}
                >
                  <label className="review-select">
                    <span className="review-name">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(event) => {
                          toggle(change.id)
                          // On a short screen the checkbox can be in view
                          // while the amounts underneath it are still cut off.
                          event.currentTarget.closest('.review-row')?.scrollIntoView({
                            block: 'nearest',
                            behavior: 'instant',
                          })
                        }}
                        aria-label={t('select', { name: label })}
                        aria-describedby={`${description}-saved ${description}-draft`}
                      />
                      <span>
                        {row.name}
                        {row.detail && <small>{row.detail}</small>}
                      </span>
                    </span>
                    <Value
                      label={t('saved')}
                      rows={row.saved}
                      side="before"
                      id={description + '-saved'}
                    />
                    <ArrowRight size={14} aria-hidden="true" />
                    <Value
                      label={t('draft')}
                      rows={row.draft}
                      side="after"
                      id={description + '-draft'}
                    />
                  </label>
                  {editable && (
                    <button
                      type="button"
                      data-testid="review-jump"
                      aria-label={t('edit', { name: label })}
                      title={t('edit', { name: label })}
                      onClick={() => {
                        jump.current = change
                        close()
                      }}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {!changes.length && <p className="p-4">{other('other')}</p>}
        </div>
        <div className="review-footer">
          <ReviewImpact
            target={picked.size || !changes.length ? preview : null}
            issue={Boolean(issue)}
            all={all}
          />
          {seen.updated && <p role="status">{t('updated')}</p>}
          {issue && <p role="alert">{issue}</p>}
          <div className="review-actions">
            <button type="button" className="workspace-button" onClick={close}>
              {t('close')}
            </button>
            <button
              type="button"
              className="workspace-button workspace-button-primary"
              data-testid="review-restore"
              onClick={restore}
              disabled={Boolean(issue) || (changes.length > 0 && picked.size === 0)}
            >
              {t('restore', { count: changes.length ? picked.size : 1 })}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
