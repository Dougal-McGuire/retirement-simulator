'use client'

import { useId, useRef, useState, type RefObject } from 'react'
import { ArrowRight, Pencil } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import {
  useActivePlan,
  useSimulationParams,
  useSimulationStore,
} from '@/lib/stores/simulationStore'
import { planDisplayName } from '@/lib/plans/planName'
import { restoreDraftSelection, type DraftChange } from '@/lib/simulation/draftChanges'
import { timelineIssues } from '@/lib/validation/fieldValidation'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useSettingValues } from './useSettingValues'
import { changeEditTarget } from './changeTarget'
import { useWorkspace } from './WorkspaceProvider'
import { useDraftChanges } from './useDraftChanges'
import { usePlanUndo } from './PlanUndo'
import './draft-review.css'

type ReviewRow = {
  name: string
  detail?: string
  saved: string[]
  draft: string[]
}

function useReviewRow(saved: SimulationParams, draft: SimulationParams) {
  const values = useSettingValues()
  const t = useTranslations('workspace.review')
  const toggle = useTranslations('parameterControls.toggle')
  const original = new Map(saved.cashFlows.map((item) => [item.id, item]))
  const current = new Map(draft.cashFlows.map((item) => [item.id, item]))
  return (change: DraftChange): ReviewRow => {
    if (change.type === 'field') {
      return {
        name: values.fieldLabel(change),
        saved: [values.field(change, change.from)],
        draft: [values.field(change, change.to)],
      }
    }
    const from = original.get(change.flow.id)
    const name = values.name(from ?? change.flow)
    if (change.type === 'flowSwitch')
      return { name, detail: t('status'), saved: [toggle(change.from)], draft: [toggle(change.to)] }
    const to = current.get(change.flow.id)
    const detail =
      change.type === 'flowAdded'
        ? t('added')
        : change.type === 'flowRemoved'
          ? t('removed')
          : t(change.type === 'flowTerms' && change.amount ? 'amount' : 'terms')
    // Switch changes have their own row and can be taken back independently.
    const terms = change.type === 'flowTerms'
    return {
      name,
      detail,
      saved: values.flow(from, to, saved, !terms),
      draft: values.flow(to, from, draft, !terms),
    }
  }
}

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

type Props = { close: () => void; trigger: RefObject<HTMLButtonElement | null> }

export function DraftReview({ close, trigger }: Props) {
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
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [seen, setSeen] = useState({ saved, draft, updated: false })
  if (seen.draft !== draft || seen.saved !== saved) {
    setSeen({ saved, draft, updated: true })
    setPicked(new Set())
  }

  const all = picked.size > 0 && picked.size === changes.length
  const preview = restoreDraftSelection(saved, draft, picked)
  const ages = timelineIssues(preview).find((issue) => issue.severity === 'error')
  const losesReturn =
    preview.currentAssets === 0 &&
    changes.some((change) => change.id === 'field:initialUnrealizedGain') &&
    !picked.has('field:initialUnrealizedGain')
  const issue = losesReturn
    ? t('empty')
    : ages && !all && picked.size
      ? `${validation(ages.id)} ${t('ages')}`
      : null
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
        message: t('done', { count }),
      },
      () => {
        if (all || !changes.length) state.revertPlanDraft()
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
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (jump.current) {
            openEditor(changeEditTarget(jump.current), trigger.current)
          } else {
            const fallback = document.querySelector<HTMLElement>(
              '[data-testid="plan-menu-trigger"]'
            )
            const target = trigger.current ?? fallback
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
          <ul>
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
                        onChange={() => toggle(change.id)}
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
