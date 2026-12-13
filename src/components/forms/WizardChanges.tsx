'use client'

import { useRef } from 'react'
import { ChevronRight, ListChecks } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useActivePlan, useSimulationParams } from '@/lib/stores/simulationStore'
import { draftChangesFor } from '@/components/workspace/useDraftChanges'
import { PlanChanges } from '@/components/plans/PlanChanges'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

/** Review the entire draft, including edits made before opening setup.
 * The save decision and its typed name stay mounted while reading. */
export function WizardChanges({ firstRun, disabled }: { firstRun: boolean; disabled: boolean }) {
  const saved = useActivePlan()
  const draft = useSimulationParams()
  const review = useTranslations('workspace.review')
  const t = useTranslations('setup.finish')
  const list = useRef<HTMLDivElement>(null)
  if (!saved) return null
  const count = draftChangesFor(saved.params, draft).length
  if (!count) return null
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="setup-changes-open"
          disabled={disabled}
          data-testid="setup-changes-open"
        >
          <ListChecks size={17} aria-hidden="true" />
          {review('open', { count })}
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </DialogTrigger>
      <DialogContent
        className="proposal-dialog setup-changes"
        data-testid="setup-changes"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          list.current?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader>
          <DialogTitle>{review('title')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t(firstRun ? 'reviewExample' : 'reviewPlan')}
          </DialogDescription>
        </DialogHeader>
        <div
          className="proposal-scroll"
          role="region"
          aria-label={review('open', { count })}
          tabIndex={0}
          ref={list}
        >
          <PlanChanges
            saved={saved.params}
            proposal={draft}
            variant={firstRun ? 'firstRun' : 'setup'}
          />
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" data-testid="setup-changes-back">
              {t('backToSave')}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
