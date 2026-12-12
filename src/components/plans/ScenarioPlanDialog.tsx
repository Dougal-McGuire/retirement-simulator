'use client'

import { useContext, useRef, useState, type RefObject } from 'react'
import { ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { FlowPendingContext } from '@/components/forms/fields/flowEditorGuard'
import { usePlanName } from './usePlanName'
import type { SimulationParams } from '@/types'
import { fitPlanName, MAX_PLAN_NAME_LENGTH } from '@/lib/plans/planName'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { draftChangesFor } from '@/components/workspace/useDraftChanges'
import { useReviewRow } from '@/components/workspace/useReviewRow'
import './scenario-plan.css'

interface ScenarioPlanDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sourceName: string
  suggestedName: string
  /** Explain which inputs from a separate test carry into the copy. */
  note?: string
  /** The saved source and the actual new plan, including prior edits to the draft. */
  saved?: SimulationParams
  proposal?: SimulationParams
  /** On failure keep the dialog and the name intact and show the reason. */
  onConfirm: (name: string) => string | void
  blockedReason?: string
  variant?: 'scenario' | 'draft'
  returnFocusRef?: RefObject<HTMLElement | null>
}

function PlanValues({ label, lines }: { label: string; lines: string[] }) {
  return (
    <span className="proposal-values">
      <span className="sr-only">{label}</span>
      {lines.map((line, index) => (
        <span key={index}>{line}</span>
      ))}
    </span>
  )
}

function PlanChanges({ saved, proposal }: { saved: SimulationParams; proposal: SimulationParams }) {
  const review = useTranslations('workspace.review')
  const t = useTranslations('plans.dialogs.scenario')
  const changes = draftChangesFor(saved, proposal)
  const describe = useReviewRow(saved, proposal, true)
  if (!changes.length) return <p className="proposal-empty">{t('noChanges')}</p>
  return (
    <>
      <div className="proposal-head" aria-hidden="true">
        <span>{review('field')}</span>
        <span>{review('saved')}</span>
        <span>{t('newPlan')}</span>
      </div>
      <ul data-testid="scenario-plan-changes" className="proposal-rows">
        {changes.map((change) => {
          const row = describe(change)
          return (
            <li key={change.id}>
              <span className="proposal-field">
                {row.name}
                {row.detail && <small>{row.detail}</small>}
              </span>
              <PlanValues label={review('saved')} lines={row.saved} />
              <ArrowRight size={15} aria-hidden="true" />
              <PlanValues label={t('newPlan')} lines={row.draft} />
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** Mounted afresh for each opening so that the prefilled name is ready before focus lands. */
function PlanForm({
  suggestedName,
  note,
  sourceName,
  saved,
  proposal,
  variant = 'scenario',
  blockedReason,
  onConfirm,
  onOpenChange,
  nameRef,
}: ScenarioPlanDialogProps & { nameRef: RefObject<HTMLInputElement | null> }) {
  const t = useTranslations('plans')
  const td = useTranslations('plans.dialogs.saveDraft')
  const ts = useTranslations('plans.dialogs.scenario')
  const tc = useTranslations('workspace.changes')
  const pendingItem = useContext(FlowPendingContext)?.field
  const [name, setName] = useState(() => fitPlanName(suggestedName))
  const preview = usePlanName(name)
  const [failure, setFailure] = useState<string | null>(null)
  const error = blockedReason ?? failure
  const draft = variant === 'draft'
  const count = saved && proposal ? draftChangesFor(saved, proposal).length : 0
  const confirm = () => {
    if (!preview.name || blockedReason || !proposal) return
    const problem = onConfirm(preview.name)
    if (problem) {
      setFailure(problem)
      return
    }
    onOpenChange(false)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{draft ? td('title') : ts('title')}</DialogTitle>
      </DialogHeader>
      <div className="proposal-name">
        <Label htmlFor="scenario-plan-name">{draft ? td('label') : ts('label')}</Label>
        <Input
          id="scenario-plan-name"
          ref={nameRef}
          value={name}
          maxLength={MAX_PLAN_NAME_LENGTH}
          onChange={(event) => {
            setName(event.target.value)
            setFailure(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) confirm()
          }}
          placeholder={draft ? td('placeholder') : ts('placeholder')}
          aria-describedby={error ? 'scenario-plan-error' : preview.describedBy}
        />
        {!error && preview.notice}
        {error && (
          <p id="scenario-plan-error" role="alert" data-testid="scenario-plan-error">
            {error}
          </p>
        )}
      </div>
      <div className="proposal-scroll" role="region" aria-label={ts('changes')} tabIndex={0}>
        <DialogDescription>
          {draft
            ? td('description', { source: sourceName })
            : ts(pendingItem ? 'pendingItem' : 'description', { source: sourceName })}
          {note && <> {note}</>}
        </DialogDescription>
        {saved && proposal && <PlanChanges saved={saved} proposal={proposal} />}
      </div>
      <DialogFooter>
        <span className="proposal-count">{tc('count', { count })}</span>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          {t('actions.cancel')}
        </Button>
        <Button
          type="button"
          onClick={confirm}
          disabled={!name.trim() || Boolean(blockedReason) || !proposal}
          data-testid={draft ? 'save-draft-confirm' : 'scenario-plan-confirm'}
        >
          {draft ? td('confirm') : ts('confirm')}
        </Button>
      </DialogFooter>
    </>
  )
}

export function ScenarioPlanDialog(props: ScenarioPlanDialogProps) {
  const nameRef = useRef<HTMLInputElement>(null)
  const draft = props.variant === 'draft'
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        className="proposal-dialog bg-card"
        data-testid={draft ? 'save-draft-dialog' : 'scenario-plan-dialog'}
        onOpenAutoFocus={(event) => {
          const input = nameRef.current
          if (!input) return
          event.preventDefault()
          input.focus({ preventScroll: true })
          input.select()
        }}
        onCloseAutoFocus={(event) => {
          const trigger = props.returnFocusRef?.current
          // The save caret disappears once the draft becomes a variant.
          const target = trigger?.isConnected
            ? trigger
            : document.querySelector<HTMLElement>('[data-testid="plan-menu-trigger"]')
          if (!target) return
          event.preventDefault()
          target.focus({ preventScroll: true })
        }}
      >
        <PlanForm {...props} nameRef={nameRef} />
      </DialogContent>
    </Dialog>
  )
}
