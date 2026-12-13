'use client'

import { memo, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight, ChevronDown, Undo2, X } from 'lucide-react'
import {
  buildDraftChanges,
  draftRestoration,
  type DraftChange,
} from '@/lib/simulation/draftChanges'
import { latestUndoNotice, runLatestUndo, subscribeToUndos } from '@/components/ui/undoRegistry'
import { usePlanUndo } from './PlanUndo'
import { reviewIntent, useDraftReview } from './DraftReviewProvider'
import { usePlanIsDirty, useSimulationStore } from '@/lib/stores/simulationStore'
import { Popover } from './Popover'
import { changeEditTarget } from './changeTarget'
import type { PanelMode } from './usePanelMode'
import { useChangeLabel, useDraftChanges } from './useDraftChanges'
import { useWorkspace } from './WorkspaceProvider'

const undoNotice = 'review-restored-toast'

/**
 * How many chips the head shows before it folds the rest into "+n": three
 * beside the column, two where the drawer lies over the canvas, one on a
 * phone — as many as stay readable on the row's one line.
 */
const HEAD_CHIP_LIMIT: Record<PanelMode, number> = { docked: 3, drawer: 2, sheet: 1 }

/**
 * Choose the next change (or the preceding one at the end) while the row is
 * still present. An immediate keyboard Undo can put it back at its original
 * position before the next paint. Keep the neighbour, even in that case.
 */
function focusAfterRestore(button: HTMLButtonElement) {
  const list = button.closest('ul')
  const selector = 'button[data-testid="change-revert"]'
  const before = Array.from(list?.querySelectorAll<HTMLButtonElement>(selector) ?? [])
  const position = before.indexOf(button)
  const neighbour = before[position + 1] ?? before[position - 1]
  const focused = document.activeElement
  requestAnimationFrame(() => {
    // Do not steal focus if the reader has already moved on.
    if (document.activeElement !== focused && document.activeElement !== document.body) return
    // A collapsed row may show just one change at a time.
    const next = neighbour?.isConnected
      ? neighbour
      : list?.isConnected
        ? list.querySelector<HTMLButtonElement>(selector)
        : null
    if (next) {
      next.focus({ preventScroll: true })
      next.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    } else {
      document
        .querySelector<HTMLButtonElement>('[data-testid="plan-menu-trigger"]')
        ?.focus({ preventScroll: true })
    }
  })
}

function useTakeBackChange(review: ReturnType<typeof useDraftReview>) {
  const t = useTranslations('workspace.review')
  const runWithUndo = usePlanUndo()
  return (
    button: HTMLButtonElement,
    change: DraftChange,
    close?: () => HTMLButtonElement | null
  ) => {
    const state = useSimulationStore.getState()
    const saved = state.plans.find((plan) => plan.id === state.activePlanId)?.params
    if (!saved) return
    const changes = buildDraftChanges(saved, state.params)
    if (!changes.some((item) => item.id === change.id)) return
    const { params, all, losesReturn, invalidDate } = draftRestoration(
      saved,
      state.params,
      new Set([change.id]),
      changes
    )
    // An unfinished budget item could supply a newer amount while the
    // prompt is open. Let the reader confirm the actual selection then.
    if (review.pending || losesReturn || invalidDate) {
      review.open(close?.() ?? button, change.id)
      return
    }
    focusAfterRestore(button)
    runWithUndo({ testId: undoNotice, message: t('done', { count: 1 }) }, () => {
      if (all) state.revertPlanDraft()
      else state.updateParams(params)
    })
  }
}

/** One change with a jump button and its ✕: taking it back writes the working copy, like any edit. */
function ChangeChip({
  change,
  label,
  onJump,
}: {
  change: DraftChange
  label: string
  onJump?: () => HTMLButtonElement | null
}) {
  const t = useTranslations('workspace.changes')
  const { openEditor } = useWorkspace()
  const review = useDraftReview()
  const takeBack = useTakeBackChange(review)
  return (
    <li className="ws-chip" data-testid="change-chip" data-change={change.id}>
      <button
        type="button"
        className="ws-chip-label ws-chip-jump"
        data-testid="change-jump"
        title={t('jump', { change: label })}
        onClick={(event) => {
          openEditor(changeEditTarget(change), onJump?.() ?? event.currentTarget)
        }}
      >
        {label}
      </button>
      <button
        type="button"
        className="ws-chip-x"
        data-testid="change-revert"
        onMouseDown={review.keepAmountFocus}
        aria-label={t('revert', { change: label })}
        title={t('revert', { change: label })}
        onClick={(event) => takeBack(event.currentTarget, change, onJump)}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </li>
  )
}

/**
 * The head's change row: "Geändert:" and one chip per changed value
 * ("Ruhestart 62 → 64 ✕"), at most three and "+n" (which unfolds the rest).
 * ✕ takes exactly that change back; "Verwerfen" in the bar still drops all.
 * The row keeps its height while the plan is clean, so nothing below it
 * moves when the first change arrives.
 */
export const ChangeRow = memo(function ChangeRow() {
  const t = useTranslations('workspace.changes')
  const changes = useDraftChanges()
  const dirty = usePlanIsDirty()
  const labelOf = useChangeLabel()
  const { panelMode } = useWorkspace()
  const limit = HEAD_CHIP_LIMIT[panelMode]
  const [expanded, setExpanded] = useState(false)
  // Folded again once the list fits (a state reset during render, no effect).
  if (expanded && changes.length <= limit) setExpanded(false)

  const shown = expanded ? changes : changes.slice(0, limit)
  const hidden = changes.length - shown.length
  return (
    <div
      className="ws-changes"
      data-testid="change-row"
      data-dirty={dirty ? 'true' : undefined}
      data-expanded={expanded ? 'true' : undefined}
    >
      {dirty && (
        <>
          <span className="ws-changes-lead" id="change-row-label">
            {t('lead')}
          </span>
          <ul className="ws-chips" aria-labelledby="change-row-label">
            {shown.map((change) => (
              <ChangeChip key={change.id} change={change} label={labelOf(change)} />
            ))}
            {changes.length === 0 && <li className="ws-chip ws-chip-plain">{t('other')}</li>}
          </ul>
          {(hidden > 0 || expanded) && (
            <button
              type="button"
              className="ws-chip-more"
              data-testid="change-more"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? t('less') : t('more', { count: hidden })}
            </button>
          )}
        </>
      )}
    </div>
  )
})

/**
 * The dock's "n Änderungen ▾": the same chips as a list under the dock.
 * Renders nothing while the plan is clean (its slot in the dock keeps the
 * width).
 */
/**
 * Holds the dock's slot open at the width "n Änderungen ▾" will have — in the
 * device's own font, which a width in rem cannot know. An invisible copy of
 * the trigger with a wide single-digit count, stacked under the real one.
 */
export function ChangeMenuSizer() {
  const t = useTranslations('workspace.changes')
  return (
    <span className="ws-dock-changes ws-dock-changes-sizer" aria-hidden="true">
      <span className="ws-dock-changes-long">{t('count', { count: 8 })}</span>
      <span className="ws-dock-changes-short">{t('countShort', { count: 8 })}</span>
      <span className="ws-dock-count">8</span>
      <ChevronDown size={14} />
    </span>
  )
}

function ChangeMenuActions({
  count,
  close,
}: {
  count: number
  close: () => HTMLButtonElement | null
}) {
  const review = useDraftReview()
  const tReview = useTranslations('workspace.review')
  const t = useTranslations('plans.actions')
  const main = useRef<HTMLButtonElement>(null)
  const latest = useSyncExternalStore(subscribeToUndos, latestUndoNotice, () => undefined)
  const offer = latest === undoNotice
  const undo = () => {
    main.current?.focus({ preventScroll: true })
    if (latestUndoNotice() === undoNotice) runLatestUndo()
  }
  return (
    <div className="ws-change-actions">
      <button
        ref={main}
        type="button"
        className="ws-change-review"
        data-testid="change-menu-review"
        aria-haspopup="dialog"
        {...reviewIntent}
        onClick={() => review.open(close())}
      >
        <span aria-live="polite" aria-atomic="true">
          {tReview('open', { count })}
        </span>
        {!offer && <ArrowRight size={16} aria-hidden="true" />}
      </button>
      {offer && (
        <button
          type="button"
          className="ws-change-undo"
          aria-keyshortcuts="Control+Z Meta+Z"
          onKeyDown={(event) => {
            if (
              (event.ctrlKey || event.metaKey) &&
              !event.altKey &&
              !event.shiftKey &&
              event.key.toLowerCase() === 'z'
            ) {
              event.preventDefault()
              undo()
            }
          }}
          onClick={undo}
        >
          <Undo2 size={16} aria-hidden="true" />
          {t('undo')}
        </button>
      )}
    </div>
  )
}

export const ChangeMenu = memo(function ChangeMenu() {
  const t = useTranslations('workspace.changes')
  const changes = useDraftChanges()
  const dirty = usePlanIsDirty()
  const labelOf = useChangeLabel()
  if (!dirty) return null
  const count = Math.max(1, changes.length)
  return (
    <Popover
      label={t('listLabel')}
      className="ws-change-menu"
      testId="change-menu"
      align="end"
      trigger={(props) => (
        <button {...props} className="ws-dock-changes" data-testid="change-menu-trigger">
          {/* The button's name is the full wording; where the dock is tight
              it is shown abbreviated (the long form stays for assistive tech). */}
          <span className="ws-dock-changes-long">{t('count', { count })}</span>
          <span className="ws-dock-changes-short" aria-hidden="true">
            {t('countShort', { count })}
          </span>
          <span className="ws-dock-count" aria-hidden="true">
            {count}
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
    >
      {(close) => (
        <>
          <ChangeMenuActions count={count} close={close} />
          <ul className="ws-chips ws-chips-list">
            {changes.map((change) => (
              <ChangeChip key={change.id} change={change} label={labelOf(change)} onJump={close} />
            ))}
            {changes.length === 0 && <li className="ws-chip ws-chip-plain">{t('other')}</li>}
          </ul>
        </>
      )}
    </Popover>
  )
})
