'use client'

import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  ArrowRight,
  Check,
  Columns2,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { usePlanName } from './usePlanName'
import { MAX_PLANS, type Plan } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDeletePlanWithUndo, usePlanUndo } from '@/components/workspace/PlanUndo'
import { MAX_PLAN_NAME_LENGTH, planDisplayName } from '@/lib/plans/planName'
import { suggestDuplicateName } from '@/lib/stores/plans'
import { useMoney } from '@/lib/hooks/useMoney'
import {
  useActivePlan,
  useCreatePlan,
  useDuplicatePlan,
  usePlanIsDirty,
  usePlanSuccessRates,
  usePlans,
  useRenamePlan,
  useRevertPlanDraft,
  useSavePlanDraft,
  useSetActivePlan,
  useSimulationParams,
  useSimulationStore,
} from '@/lib/stores/simulationStore'
import { PlanDeleteDialog } from './PlanDeleteDialog'
import { PlanNameDialog } from './PlanNameDialog'
import { PlanSwitchGuard } from './PlanSwitchGuard'
import { showPlanStatus } from './planFeedback'

interface PlanSwitcherProps {
  selectRef: RefObject<HTMLButtonElement | null>
  onCompare: (activeId: string, otherId: string) => void
}

type Prompt = { kind: 'new' } | { kind: 'delete' | 'duplicate' | 'switch'; id: string }

/** The same rename interaction on the active plan and in the saved list. */
function RenamePlan({ plan, active, done }: { plan: Plan; active: boolean; done: () => void }) {
  const t = useTranslations('plans')
  const rename = useRenamePlan()
  const original = planDisplayName(plan, t)
  const [name, setName] = useState(original)
  const preview = usePlanName(name, plan)
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])
  // The last row may already touch the bottom of the scrolling list.
  // Keep the new label in view without moving focus out of the input.
  useLayoutEffect(() => {
    if (preview.describedBy)
      input.current?.form?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [preview.describedBy, preview.name])
  return (
    <form
      className="manager-rename"
      data-testid={active ? 'plan-switcher-inline-rename' : `plan-row-rename-form-${plan.id}`}
      onSubmit={(event) => {
        event.preventDefault()
        const next = preview.name
        if (!next) return
        if (next !== original) rename(plan.id, next)
        done()
      }}
    >
      <Input
        ref={input}
        id={active ? 'plan-rename-name' : undefined}
        data-testid={active ? 'plan-rename-input' : `plan-row-rename-input-${plan.id}`}
        value={name}
        aria-describedby={preview.describedBy}
        onChange={(event) => setName(event.target.value)}
        maxLength={MAX_PLAN_NAME_LENGTH}
        aria-label={t('dialogs.rename.label')}
        placeholder={t('dialogs.rename.placeholder')}
      />
      <Button
        type="submit"
        size="icon"
        disabled={!name.trim()}
        title={t('actions.save')}
        aria-label={t('actions.save')}
        data-testid={active ? 'plan-rename-save' : `plan-row-rename-save-${plan.id}`}
      >
        <Check aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="outline"
        aria-label={t('actions.cancel')}
        title={t('actions.cancel')}
        data-plan-cancel-rename=""
        data-testid={active ? 'plan-rename-cancel' : `plan-row-rename-cancel-${plan.id}`}
        onClick={done}
      >
        <X aria-hidden="true" />
      </Button>
      {preview.notice}
    </form>
  )
}

/** Keep the current working copy separate from the saved plans. The active
 * plan uses the draft values. Its cached success rate belongs to the saved
 * version and must not describe a newer draft. */
export function PlanSwitcher({ selectRef, onCompare }: PlanSwitcherProps) {
  const t = useTranslations('plans')
  const tw = useTranslations('workspace')
  const format = useFormatter()
  const money = useMoney()
  const plans = usePlans()
  const active = useActivePlan()
  const draft = useSimulationParams()
  const isDirty = usePlanIsDirty()
  const rates = usePlanSuccessRates()
  const setActivePlan = useSetActivePlan()
  const createPlan = useCreatePlan()
  const duplicatePlan = useDuplicatePlan()
  const removePlan = useDeletePlanWithUndo()
  const savePlanDraft = useSavePlanDraft()
  const revertPlanDraft = useRevertPlanDraft()
  const runWithUndo = usePlanUndo()
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const lastActive = useRef(active?.id)
  const renameTrigger = useRef<HTMLButtonElement | null>(null)

  useLayoutEffect(() => {
    if (lastActive.current === active?.id) return
    lastActive.current = active?.id
    if (panel.current) panel.current.scrollTop = 0
    selectRef.current?.focus({ preventScroll: true })
  }, [active?.id, selectRef])

  useLayoutEffect(() => {
    if (!editing && renameTrigger.current) {
      renameTrigger.current.focus()
      renameTrigger.current = null
    }
  }, [editing])

  if (!active) return null
  const nameOf = (plan: Plan) => planDisplayName(plan, t)
  const activeName = nameOf(active)
  const others = plans.filter((plan) => plan.id !== active.id)
  const full = plans.length >= MAX_PLANS
  const target = prompt && 'id' in prompt ? plans.find((plan) => plan.id === prompt.id) : undefined
  const targetName = target ? nameOf(target) : activeName
  const editingActive = editing === active.id

  const show = (next: Prompt, button: HTMLElement | null) => {
    returnTo.current = button
    setPrompt(next)
  }
  const hide = () => setPrompt(null)
  const rename = (plan: Plan, button: HTMLButtonElement) => {
    renameTrigger.current = button
    setEditing(plan.id)
  }
  const focusActive = () => {
    returnTo.current = selectRef.current
    if (panel.current) panel.current.scrollTop = 0
    selectRef.current?.focus({ preventScroll: true })
  }
  const switchTo = (id: string, invoker: HTMLElement | null) => {
    if (id === active.id) return
    if (isDirty) show({ kind: 'switch', id }, invoker)
    else setActivePlan(id)
  }
  const summary = (plan: Plan) => {
    const current = plan.id === active.id
    const params = current ? draft : plan.params
    const rate = rates[plan.id]
    return (
      <span className="manager-summary" data-testid={current ? 'plan-active-details' : undefined}>
        <span>{t('switcher.age', { age: params.retirementAge })}</span>
        <span>{t('switcher.assets', { assets: money.full(params.currentAssets) })}</span>
        {!(current && isDirty) && (
          <span>
            {typeof rate === 'number'
              ? t('switcher.successRate', {
                  rate: format.number(rate / 100, { style: 'percent', maximumFractionDigits: 1 }),
                })
              : t('switcher.notSimulated')}
          </span>
        )}
      </span>
    )
  }
  return (
    <div
      ref={panel}
      data-testid="plan-switcher"
      className="plan-library"
      role="region"
      aria-label={t('switcher.allPlans')}
      tabIndex={0}
    >
      <section className="manager-current" aria-label={t('switcher.ariaLabel')}>
        <div className="manager-active-head">
          <h3>{t('switcher.ariaLabel')}</h3>
          <span data-testid="plan-dirty-badge" data-dirty={isDirty || undefined}>
            {isDirty ? (
              t('dirty.badge')
            ) : (
              <>
                <Check size={15} aria-hidden="true" />
                {t('dirty.clean')}
              </>
            )}
          </span>
        </div>
        {editingActive ? (
          <RenamePlan plan={active} active done={() => setEditing(null)} />
        ) : (
          <Select
            value={active.id}
            disabled={Boolean(editing)}
            onValueChange={(id) => switchTo(id, selectRef.current)}
          >
            <SelectTrigger
              ref={selectRef}
              className="manager-select"
              aria-label={t('switcher.ariaLabel')}
              data-testid="plan-switcher-select"
            >
              <SelectValue placeholder={activeName}>{activeName}</SelectValue>
            </SelectTrigger>
            <SelectContent
              position="popper"
              sideOffset={4}
              collisionPadding={8}
              className="manager-options"
            >
              {plans.map((plan) => (
                <SelectItem key={plan.id} value={plan.id} textValue={nameOf(plan)}>
                  {nameOf(plan)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {summary(active)}
        {isDirty && (
          <div className="manager-draft" data-testid="plan-dirty-actions">
            <span>{t('dirty.hint')}</span>
            <div>
              <Button
                disabled={Boolean(editing)}
                data-testid="plan-save-draft"
                onClick={() => {
                  savePlanDraft()
                  showPlanStatus(t('dirty.savedToast', { name: activeName }))
                  focusActive()
                }}
              >
                <Save aria-hidden="true" />
                {t('actions.saveToPlan')}
              </Button>
              <Button
                disabled={Boolean(editing)}
                variant="outline"
                data-testid="plan-revert-draft"
                onClick={() => {
                  runWithUndo(
                    {
                      testId: 'plan-discarded-toast',
                      message: tw('discardedShort'),
                      inDialog: true,
                    },
                    revertPlanDraft
                  )
                  focusActive()
                }}
              >
                <RotateCcw aria-hidden="true" />
                {t('actions.revert')}
              </Button>
            </div>
          </div>
        )}
        <div className="manager-actions">
          <Button
            type="button"
            variant="outline"
            disabled={full || Boolean(editing)}
            onClick={(e) => show({ kind: 'new' }, e.currentTarget)}
            data-testid="plan-new"
          >
            <Plus aria-hidden="true" />
            {t('actions.new')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={Boolean(editing)}
            onClick={(e) => rename(active, e.currentTarget)}
            data-testid="plan-rename"
          >
            <Pencil aria-hidden="true" />
            {t('actions.rename')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={full || Boolean(editing)}
            onClick={(e) => show({ kind: 'duplicate', id: active.id }, e.currentTarget)}
            data-testid="plan-duplicate"
          >
            <Copy aria-hidden="true" />
            {t('actions.duplicate')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="manager-delete"
            disabled={!others.length || Boolean(editing)}
            onClick={(e) => show({ kind: 'delete', id: active.id }, e.currentTarget)}
            data-testid="plan-delete"
          >
            <Trash2 aria-hidden="true" />
            {t('actions.delete')}
          </Button>
        </div>
        {full && <p className="manager-limit">{t('switcher.limit', { max: MAX_PLANS })}</p>}
      </section>
      {others.length > 0 && (
        <section className="manager-others">
          <h3>{t('switcher.other')}</h3>
          <ul data-testid="plan-manager-list">
            {others.map((plan) => {
              const name = nameOf(plan)
              const editingThis = editing === plan.id
              return (
                <li key={plan.id} data-testid={`plan-row-${plan.id}`}>
                  {editingThis && (
                    <RenamePlan plan={plan} active={false} done={() => setEditing(null)} />
                  )}
                  <button
                    type="button"
                    className="manager-open"
                    hidden={editingThis}
                    disabled={Boolean(editing)}
                    data-testid={`plan-row-select-${plan.id}`}
                    onClick={(e) => switchTo(plan.id, e.currentTarget)}
                  >
                    <span className="manager-name">
                      <span>{name}</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </span>
                    {summary(plan)}
                  </button>
                  <div className="manager-row-actions" hidden={editingThis}>
                    <Button
                      variant="outline"
                      disabled={Boolean(editing)}
                      onClick={() => onCompare(active.id, plan.id)}
                      aria-label={t('switcher.compareWith', { name })}
                      data-testid={`plan-row-compare-${plan.id}`}
                    >
                      <Columns2 aria-hidden="true" />
                      {t('switcher.compare')}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={Boolean(editing)}
                      onClick={(e) => rename(plan, e.currentTarget)}
                      aria-label={`${t('actions.rename')}: ${name}`}
                      title={t('actions.rename')}
                      data-testid={`plan-row-rename-${plan.id}`}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={full || Boolean(editing)}
                      onClick={(e) => show({ kind: 'duplicate', id: plan.id }, e.currentTarget)}
                      aria-label={`${t('actions.duplicate')}: ${name}`}
                      title={t('actions.duplicate')}
                      data-testid={`plan-row-duplicate-${plan.id}`}
                    >
                      <Copy aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="manager-delete"
                      disabled={Boolean(editing)}
                      onClick={(e) => show({ kind: 'delete', id: plan.id }, e.currentTarget)}
                      aria-label={`${t('actions.delete')}: ${name}`}
                      title={t('actions.delete')}
                      data-testid={`plan-row-delete-${plan.id}`}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <PlanNameDialog
        open={prompt?.kind === 'new'}
        onOpenChange={(visible) => {
          if (!visible) hide()
        }}
        returnFocusRef={returnTo}
        inputId="plan-new-name"
        title={t('dialogs.new.title')}
        description={t('dialogs.new.description')}
        label={t('dialogs.new.label')}
        placeholder={t('dialogs.new.placeholder')}
        confirmLabel={t('actions.create')}
        onConfirm={(name) => {
          if (createPlan(name)) returnTo.current = selectRef.current
        }}
      />

      <PlanNameDialog
        open={prompt?.kind === 'duplicate' && Boolean(target)}
        onOpenChange={(visible) => {
          if (!visible) hide()
        }}
        returnFocusRef={returnTo}
        inputId="plan-duplicate-name"
        initialName={suggestDuplicateName(targetName, plans.map(nameOf))}
        title={t('dialogs.duplicate.title')}
        description={t(
          target?.id === active.id
            ? 'dialogs.duplicate.description'
            : 'dialogs.duplicate.background',
          { name: targetName }
        )}
        label={t('dialogs.duplicate.label')}
        placeholder={t('dialogs.duplicate.placeholder')}
        confirmLabel={t('actions.confirmDuplicate')}
        onConfirm={(name) => {
          if (!target) return
          const current = target.id === active.id
          const created = current
            ? duplicatePlan(active.id, name)
            : createPlan(name, target.params, { activate: false })
          if (!created) return
          if (current) returnTo.current = selectRef.current
          const actual = useSimulationStore.getState().plans.find((plan) => plan.id === created)
          if (actual) showPlanStatus(t('duplicated.toast', { name: nameOf(actual) }))
        }}
      />
      <PlanDeleteDialog
        open={prompt?.kind === 'delete' && Boolean(target)}
        active={target?.id === active.id}
        onOpenChange={(visible) => {
          if (!visible) hide()
        }}
        returnFocusRef={returnTo}
        planName={targetName}
        onConfirm={() => {
          if (!target) return
          returnTo.current = selectRef.current
          removePlan(target)
        }}
      />
      <PlanSwitchGuard
        pendingPlanId={prompt?.kind === 'switch' && target ? target.id : null}
        activeName={activeName}
        onDone={hide}
        onSwitched={() => {
          returnTo.current = selectRef.current
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = returnTo.current
          if (target?.isConnected) target.focus()
          else focusActive()
        }}
      />
    </div>
  )
}
