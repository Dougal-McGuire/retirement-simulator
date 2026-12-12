'use client'

import { memo, useRef } from 'react'
import { useTranslations } from 'next-intl'
import {
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  List,
  ListFilter,
  Wallet,
  Waypoints,
} from 'lucide-react'
import { COLUMN_GROUPS } from '@/components/plans/planSections'
import { Popover } from '../Popover'
import { useWorkspace } from '../WorkspaceProvider'

const icons = {
  person: CalendarDays,
  savings: Wallet,
  flows: ListFilter,
  rule: Waypoints,
  market: ChartNoAxesCombined,
}

/** Access to all five groups, including the ones below a long flow list.
 * Shares the existing hash, focus, and scroll behavior of an editor link. */
export const GroupJump = memo(function GroupJump() {
  const t = useTranslations('workspace.column')
  const { openEditor } = useWorkspace()
  const anchor = useRef<HTMLDivElement>(null)
  return (
    <div className="ws-group-jump" ref={anchor}>
      <Popover
        label={t('jump')}
        kind="menu"
        trigger={(props) => (
          <button {...props} className="ws-group-jump-button" data-testid="group-jump">
            <List size={16} aria-hidden="true" />
            {t('jump')}
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        )}
      >
        {(close) =>
          COLUMN_GROUPS.map(({ id, titleKey }) => {
            const Icon = icons[id]
            return (
              <button
                type="button"
                role="menuitem"
                className="ws-menu-item"
                key={id}
                data-testid={`jump-${id}`}
                onClick={() => {
                  close()
                  openEditor(
                    id === 'rule' ? { section: 'withdrawal' } : { panel: id },
                    anchor.current?.querySelector('button')
                  )
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {t(`groups.${titleKey}`)}
              </button>
            )
          })
        }
      </Popover>
    </div>
  )
})
