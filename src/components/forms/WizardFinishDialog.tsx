'use client'

import { useRef, useState, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { MAX_PLANS } from '@/types'
import {
  useActivePlanId,
  useDuplicatePlan,
  usePlanIsDirty,
  usePlans,
  useRenamePlan,
  useRevertPlanDraft,
  useSavePlanDraft,
} from '@/lib/stores/simulationStore'
import { WizardChanges } from './WizardChanges'
import { PlanNameDialog } from '@/components/plans/PlanNameDialog'
import { MAX_PLAN_NAME_LENGTH } from '@/lib/plans/planName'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface FinishProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  firstRun: boolean
  pending: boolean
  returnFocusRef: RefObject<HTMLButtonElement | null>
  onFinish: () => void
}

/** The wizard edits a draft. Leave it intact until a save succeeds or
 * the user confirms that they want to go back to the saved plan. */
export function WizardFinishDialog({
  open,
  onOpenChange,
  name,
  firstRun,
  pending,
  returnFocusRef,
  onFinish,
}: FinishProps) {
  const t = useTranslations('setup.finish')
  const tp = useTranslations('plans')
  const activeId = useActivePlanId()
  const atLimit = usePlans().length >= MAX_PLANS
  const dirty = usePlanIsDirty()
  const rename = useRenamePlan()
  const save = useSavePlanDraft()
  const revert = useRevertPlanDraft()
  const duplicate = useDuplicatePlan()
  const [draftName, setDraftName] = useState('')
  const [newPlanOpen, setNewPlanOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const newPlanButton = useRef<HTMLButtonElement>(null)

  function update() {
    if (pending) return
    if (firstRun && draftName.trim()) rename(activeId, draftName.trim())
    if (firstRun || dirty) save()
    onFinish()
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) onOpenChange(next)
        }}
      >
        <DialogContent
          className="setup-finish"
          data-testid="wizard-finish-dialog"
          showCloseButton={!pending}
          onCloseAutoFocus={(event) => {
            if (pending || !returnFocusRef.current?.isConnected) return
            event.preventDefault()
            // The dialog restores focus after removal. Keep a field
            // already selected by the user ready for the next keystroke.
            const focused = document.activeElement
            if (!focused || focused === document.body) returnFocusRef.current.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {t(firstRun ? 'firstRunTitle' : dirty ? 'title' : 'cleanTitle')}
            </DialogTitle>
            <DialogDescription>
              {firstRun
                ? t('firstRunDescription', { name })
                : dirty
                  ? t('descriptionNamed', { name })
                  : t('descriptionClean')}
            </DialogDescription>
          </DialogHeader>
          {firstRun && (
            <div>
              <Label htmlFor="wizard-plan-name">{tp('dialogs.wizard.label')}</Label>
              <Input
                id="wizard-plan-name"
                autoFocus
                maxLength={MAX_PLAN_NAME_LENGTH}
                value={draftName}
                placeholder={name}
                disabled={pending}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) update()
                }}
              />
            </div>
          )}
          {dirty && <WizardChanges firstRun={firstRun} disabled={pending} />}
          {atLimit && !firstRun && (
            <p className="setup-info" id="wizard-plan-limit">
              {tp('switcher.limit', { max: MAX_PLANS })}
            </p>
          )}
          <DialogFooter className="setup-save-options">
            <Button
              type="button"
              data-testid={firstRun ? 'wizard-finish-continue' : 'wizard-finish-update'}
              onClick={update}
              disabled={pending}
              aria-busy={pending}
            >
              {pending && <Loader2 className="animate-spin" size={16} aria-hidden="true" />}
              {t(pending ? 'opening' : !firstRun && dirty ? 'update' : 'continue')}
            </Button>
            {!firstRun && (
              <Button
                variant="secondary"
                type="button"
                ref={newPlanButton}
                data-testid="wizard-finish-new"
                disabled={pending || atLimit}
                aria-haspopup="dialog"
                aria-describedby={atLimit ? 'wizard-plan-limit' : undefined}
                onClick={() => setNewPlanOpen(true)}
              >
                {t('saveAsNew')}
              </Button>
            )}
            <Button
              variant="outline"
              type="button"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              {t('back')}
            </Button>
            {!firstRun && dirty && (
              <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
                <DialogTrigger asChild>
                  <Button
                    variant="ghost"
                    type="button"
                    className="text-danger"
                    disabled={pending}
                    data-testid="wizard-finish-discard"
                  >
                    {t('discard')}
                  </Button>
                </DialogTrigger>
                <DialogContent className="setup-finish">
                  <DialogHeader>
                    <DialogTitle>{t('discardTitle')}</DialogTitle>
                    <DialogDescription>{t('discardDescription', { name })}</DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="outline" type="button" onClick={() => setDiscardOpen(false)}>
                      {tp('actions.cancel')}
                    </Button>
                    <Button
                      variant="destructive"
                      type="button"
                      onClick={() => {
                        setDiscardOpen(false)
                        revert()
                        onFinish()
                      }}
                    >
                      {t('discard')}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PlanNameDialog
        open={newPlanOpen}
        onOpenChange={setNewPlanOpen}
        returnFocusRef={newPlanButton}
        inputId="wizard-new-plan-name"
        title={tp('dialogs.wizard.title')}
        description={tp('dialogs.wizard.description')}
        label={tp('dialogs.wizard.label')}
        placeholder={tp('dialogs.wizard.placeholder')}
        confirmLabel={tp('dialogs.wizard.save')}
        onConfirm={(value) => {
          // Copy the plan being previewed, including its one-off income timing.
          if (duplicate(activeId, value)) onFinish()
        }}
      />
    </>
  )
}
