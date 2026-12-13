'use client'

import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { AssumptionGroup, useAssumptionIssues } from '@/components/forms/fields/AssumptionIssues'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { FlowGuardContext, leaveFlowEditor } from '@/components/forms/fields/flowEditorGuard'
import { useTranslations } from 'next-intl'
import { ArrowRight, ChevronDown, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { COLUMN_GROUPS, type ColumnGroup } from '@/components/plans/planSections'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { changedGroups } from '@/lib/simulation/draftChanges'
import { InputUndoNotice } from '@/components/ui/toast'
import { PristineSetupBanner } from '../PristineSetupBanner'
import { GroupJump } from './GroupJump'
import { useRouter } from '@/navigation'
import { SetupLink } from '../SetupLink'
import { useBudgetEditor } from '../useBudgetEditor'
import { useDraftChanges } from '../useDraftChanges'
import { useColumnOpen, useOpenGroups } from '../useWorkspaceUiStore'
import { useWorkspace, useWorkspaceInternals } from '../WorkspaceProvider'
import { focusField, revealFocusedField } from './focusField'
import { PANEL_CONTENT } from './panelContent'
import { ResetToDefaults } from './ResetToDefaults'
import { useGroupSummaries } from './useGroupSummaries'

interface GroupProps {
  group: ColumnGroup
  title: string
  summary: string
  open: boolean
  changed: boolean
  changedLabel: string
  onToggle: (group: ColumnGroup) => void
}

/**
 * One group of the column: a 56 px header that is a button (chevron, title,
 * a dot while the group holds unsaved changes, the group's key figure) and,
 * while open, the body with the group's inputs. The header sticks to the top
 * of the column while its group scrolls. A closed group does not mount its
 * body; the (empty) region stays, so `aria-controls` always resolves.
 */
const ColumnGroupSection = memo(function ColumnGroupSection({
  group,
  title,
  summary,
  open,
  changed,
  changedLabel,
  onToggle,
}: GroupProps) {
  const Content = PANEL_CONTENT[group]
  const refused = useAssumptionIssues().some((issue) => issue.group === group)
  const t = useTranslations('workspace.column')
  const headerId = `edit-${group}-header`
  const bodyId = `edit-${group}-body`
  return (
    <section className="ws-group" data-group={group} data-open={open ? 'true' : undefined}>
      <h3 className="ws-group-heading">
        <button
          type="button"
          id={headerId}
          className="ws-group-header"
          data-testid={`edit-${group}`}
          data-edit-panel={group}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => onToggle(group)}
        >
          <ChevronDown className="ws-group-chevron" size={16} aria-hidden="true" />
          <span className="ws-group-title">{title}</span>
          {changed && (
            <span className="ws-group-dot" data-testid={`edit-${group}-changed`}>
              <span className="sr-only">{changedLabel}</span>
            </span>
          )}
          <span
            className="ws-group-summary"
            data-refused={(!open && refused) || undefined}
            data-testid={`assumption-card-${group}`}
          >
            {!open && refused ? t('checkEntry') : summary}
          </span>
        </button>
      </h3>
      <div
        id={bodyId}
        className="ws-group-body"
        role="region"
        aria-labelledby={headerId}
        hidden={!open}
      >
        {/* A body that fails (or whose chunk does not arrive) keeps the
            column and the other groups usable. */}
        {/* A closed group normally unmounts. Retain a refused entry so
            folding the group cannot silently replace it on submission. */}
        {(open || refused) && (
          <SectionBoundary name={`panel-${group}`}>
            <AssumptionGroup.Provider value={group}>
              <Content />
            </AssumptionGroup.Provider>
          </SectionBoundary>
        )}
      </div>
    </section>
  )
})

/** The five groups; re-renders with every edit (summaries, dots), the frame around it does not. */
function ColumnGroups() {
  const t = useTranslations('workspace.column')
  const { toggleGroup } = useWorkspace()
  const budgetGuard = useContext(FlowGuardContext)
  const toggle = useCallback(
    (group: ColumnGroup) => {
      if (group === 'flows' && budgetGuard) leaveFlowEditor(budgetGuard, () => toggleGroup(group))
      else toggleGroup(group)
    },
    [toggleGroup, budgetGuard]
  )
  const planId = useSimulationStore((state) => state.activePlanId)
  const openGroups = useOpenGroups()
  const summaries = useGroupSummaries()
  const changes = useDraftChanges()
  const changed = useMemo(() => changedGroups(changes), [changes])
  return (
    <>
      {COLUMN_GROUPS.map(({ id, titleKey }) => (
        <ColumnGroupSection
          key={id === 'flows' ? id : `${planId}-${id}`}
          group={id}
          title={t(`groups.${titleKey}`)}
          summary={summaries[id]}
          open={openGroups.includes(id)}
          changed={changed.has(id)}
          changedLabel={t('changed')}
          onToggle={toggle}
        />
      ))}
    </>
  )
}

/**
 * The control column: every input of the plan exactly once, in five groups,
 * beside the result it changes. A foldable pane from 1180 px (sticky under
 * the bar, its own scroll); a drawer beside the resized canvas at
 * 761–1179 (below the dock, no scrim, folds to a 48 px rail); the page's
 * second mode "Eingaben" on phones. It never covers the dock.
 *
 * Several groups can be open; a deep link or an edit affordance elsewhere
 * (`openEditor`) opens the group it names, scrolls the column to the field
 * and flashes it. Nothing here saves or discards — the bar does that.
 */
export function EditPanel() {
  const budget = useBudgetEditor()
  const router = useRouter()
  const t = useTranslations('workspace.column')
  const tw = useTranslations('workspace')
  const { mode, panelMode, setColumnOpen, closeEditor } = useWorkspace()
  const { focusRequest, forgetInvoker } = useWorkspaceInternals()
  const columnOpen = useColumnOpen()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const scrollPosition = useRef(0)
  const rememberPosition = () => {
    const body = bodyRef.current
    if (body && body.clientHeight > 0) scrollPosition.current = body.scrollTop
  }

  // WebKit can reset a hidden scroller to zero. Restore the last visible
  // position before paint. Explicit requests below can still jump to a field.
  useLayoutEffect(() => {
    const body = bodyRef.current
    if (mode === 'plan' && columnOpen && body && scrollPosition.current > 0) {
      body.scrollTop = scrollPosition.current
    }
  }, [mode, columnOpen])

  useEffect(() => {
    const body = bodyRef.current
    if (!body || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => revealFocusedField(body))
    observer.observe(body)
    return () => observer.disconnect()
  }, [])

  // Every request to show a group: its field (scrolled to a third of the
  // column and flashed) or, with none, its header at the top of the column.
  // Two frames first, so the group has mounted; a code-split body is waited
  // for. Only the column scrolls — never the window.
  useEffect(() => {
    if (!focusRequest) return
    const { group, fieldId, focus } = focusRequest
    let cancelled = false
    let frame = 0
    const started = performance.now()
    const attempt = () => {
      if (cancelled) return
      const body = bodyRef.current
      if (!body) return
      const section = body.querySelector<HTMLElement>(`[data-group="${group}"]`)
      // A quick second tap may already have closed this group or put the
      // caret in a field. Do not scroll away from that newer action.
      if (!section?.hasAttribute('data-open')) return
      // Even an explicit group link only needs to focus the heading
      // until the user gets inside. Keep links to specific fields working.
      if (
        (!focus || !fieldId) &&
        section.querySelector('.ws-group-body')?.contains(document.activeElement)
      )
        return
      if (fieldId) {
        if (focusField(fieldId, body)) return
        // The form takes the place of its row while it is open.
        const row = group === 'flows' && /^cashflow-(price|switch|edit)-(.+)$/.exec(fieldId)
        if (row && focusField(`cashflow-${row[1] === 'price' ? 'amount' : 'name'}-${row[2]}`, body))
          return
        const region = section?.querySelector('.ws-group-body')
        const loading = !region?.firstElementChild || region.querySelector('[data-panel-loading]')
        if (loading && performance.now() - started < 3000) {
          frame = window.requestAnimationFrame(attempt)
          return
        }
      }
      body.scrollTop += section.getBoundingClientRect().top - body.getBoundingClientRect().top
      if (focus) {
        section.querySelector<HTMLElement>('.ws-group-header')?.focus({ preventScroll: true })
      }
    }
    frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(attempt)
    })
    return () => {
      cancelled = true
      window.cancelAnimationFrame(frame)
    }
  }, [focusRequest])

  // `null`: the width has not been looked at yet and CSS decides.
  const folded = columnOpen === false
  const ToggleIcon = folded ? ChevronsLeft : ChevronsRight

  return (
    <aside
      id="edit-panel"
      data-testid="edit-panel"
      data-mode={panelMode}
      // Until the width has been looked at (server HTML, first paint) there
      // is no attribute and CSS decides: a pane from 1180 px, an open drawer
      // from 1000, a rail below, nothing on phones. Saying "open" here would
      // flash the column over a phone's canvas before hydration.
      data-open={columnOpen === null ? undefined : columnOpen}
      className="ws-panel"
      aria-labelledby="edit-panel-title"
      // Help tips opened in the column stay inside it (see `InfoTip`).
      data-tip-boundary
      // Escape: back to what led into the column (a ✎ label, a diagram item,
      // a pointer in a section). A popover or tip that used the key first has
      // already claimed it.
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        rememberPosition()
        closeEditor()
      }}
      // Focus that leaves on its own (Tab, a click on the canvas) ends that
      // way back; a later Escape must not jump to a stale place.
      onBlur={(event) => {
        const next = event.relatedTarget
        if (next instanceof Node && !event.currentTarget.contains(next)) forgetInvoker()
      }}
    >
      <div className="ws-panel-top">
        <h2 ref={titleRef} id="edit-panel-title" data-testid="edit-panel-title" tabIndex={-1}>
          {t('title')}
        </h2>
        {(!folded || panelMode !== 'docked') && <PristineSetupBanner />}
        {mode === 'plan' && panelMode === 'sheet' && columnOpen && (
          <InputUndoNotice returnFocusRef={titleRef} />
        )}
        <GroupJump />
        {/* Keep one toggle and its keyboard focus as the pane folds. */}
        <button
          type="button"
          className="ws-panel-toggle"
          data-testid="edit-panel-toggle"
          data-column-toggle
          aria-expanded={!folded}
          aria-controls="edit-panel-body"
          aria-label={folded ? t('unfold') : t('fold')}
          title={folded ? t('unfold') : t('fold')}
          onClick={() => {
            // A jump can finish before WebKit delivers its scroll event.
            if (!folded) rememberPosition()
            setColumnOpen(folded)
          }}
        >
          <ToggleIcon size={18} aria-hidden="true" />
          <span className="ws-panel-toggle-label" aria-hidden="true">
            {t('title')}
          </span>
        </button>
      </div>

      <div
        ref={bodyRef}
        id="edit-panel-body"
        className="ws-panel-body @container"
        onScroll={rememberPosition}
      >
        <ColumnGroups />
        <footer className="ws-column-footer">
          <p className="ws-footnote">{tw('cards.startingValues')}</p>
          <div className="ws-column-footer-actions">
            <SetupLink
              className="ws-text-link"
              data-testid="setup-link"
              onNavigate={(event) => {
                if (!budget.field) return
                event.preventDefault()
                budget.leave(() => router.push('/setup'))
              }}
            >
              {tw('guidedSetup')}
              <ArrowRight size={14} aria-hidden="true" />
            </SetupLink>
            <ResetToDefaults />
          </div>
        </footer>
      </div>
    </aside>
  )
}
