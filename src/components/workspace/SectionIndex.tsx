'use client'

import { memo, type MouseEvent } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRightLeft, ChartNoAxesCombined, Gauge, SlidersHorizontal, Wallet } from 'lucide-react'
import { useActiveSection, useColumnOpen } from './useWorkspaceUiStore'
import { useWorkspace } from './WorkspaceProvider'
import { cashflowIntent } from './sections/CashflowSection'
import { leversIntent } from './sections/LeversSection'
import { WORKSPACE_SECTIONS, type WorkspaceSectionId } from './workspaceNav'

const sectionIntent = {
  cashflow: cashflowIntent,
  levers: leversIntent,
  result: undefined,
  withdrawal: undefined,
}

const sectionIcons = {
  result: ChartNoAxesCombined,
  cashflow: ArrowRightLeft,
  withdrawal: Wallet,
  levers: Gauge,
}

/** The same four links above the canvas or in the phone's fixed navigation.
 * Only one set mounts. The phone links stay outside the inert canvas while
 * Inputs is open, including when a budget form has unfinished edits. */
export const SectionAnchors = memo(function SectionAnchors({ phone = false }: { phone?: boolean }) {
  const t = useTranslations('workspace')
  const active = useActiveSection()
  const columnOpen = useColumnOpen()
  const { mode, panelMode, scrollToSection, closeEditor, setColumnOpen, exitCompare } =
    useWorkspace()
  if (phone !== (panelMode === 'sheet')) return null
  const editing = phone && columnOpen === true && mode === 'plan'

  const onClick = (event: MouseEvent<HTMLAnchorElement>, id: WorkspaceSectionId) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    if (mode === 'compare') exitCompare({ section: id })
    // Returning to the view underneath the editor keeps the reading position.
    // Once there, tapping the current section again goes to the top.
    else if (editing && active === id) closeEditor()
    else scrollToSection(id, { focus: true })
  }

  const toggleInputs = () => {
    if (mode === 'compare') exitCompare({ column: true })
    else if (editing) closeEditor()
    else setColumnOpen(true, { focus: true })
  }

  return (
    <nav
      id="navigation"
      className={phone ? 'ws-destinations' : 'ws-anchors'}
      aria-label={t('navigation')}
      data-testid="section-index"
    >
      <ol>
        {WORKSPACE_SECTIONS.map((id) => {
          const Icon = sectionIcons[id]
          return (
            <li key={id}>
              <a
                href={`#${id}`}
                data-testid={`section-link-${id}`}
                data-section-link={id}
                {...sectionIntent[id]}
                data-resume={(editing && active === id) || undefined}
                aria-current={mode === 'plan' && !editing && active === id ? 'location' : undefined}
                onClick={(event) => onClick(event, id)}
              >
                {phone && <Icon size={20} aria-hidden="true" />}
                {t(`sections.${id}.title`)}
              </a>
            </li>
          )
        })}
        {phone && (
          <li>
            <button
              type="button"
              data-testid="mode-edit"
              aria-pressed={editing}
              onClick={toggleInputs}
            >
              <SlidersHorizontal size={20} aria-hidden="true" />
              {t('modes.edit')}
            </button>
          </li>
        )}
      </ol>
    </nav>
  )
})

/** Keep the observed wrapper mounted across rotations so useStickyOffset
 * can reserve the right space before the first focus or scroll. */
export const ModeBar = memo(function ModeBar() {
  return (
    <div className="ws-modes" data-testid="mode-bar" data-bottom-chrome>
      <SectionAnchors phone />
    </div>
  )
})
