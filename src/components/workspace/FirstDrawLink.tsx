'use client'

import { useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useWorkspace } from './WorkspaceProvider'
import { useWorkspaceUiStore } from './useWorkspaceUiStore'

/** One link to the mean gross withdrawal in the first retirement year.
 * Only very large amounts use a shorter figure in the phone's pinned row. */
export function FirstDrawLink({
  amount,
  age,
  compact = false,
  busy = false,
}: {
  amount: number
  age: number
  compact?: boolean
  busy?: boolean
}) {
  const money = useMoney()
  const t = useTranslations('workspace')
  const displayReal = useDisplayReal()
  const { scrollToSection } = useWorkspace()
  const value = amount > 0 && amount < 1 ? money.withCents(amount) : money.full(Math.round(amount))
  const full = t('units.monthly', { amount: value })
  const brief =
    compact && amount >= 99_999.5 ? t('units.monthly', { amount: money.compact(amount) }) : full
  const heading = t('dock.draw', { age })
  const description = t('head.firstDrawHint')
  const unit = t(displayReal ? 'head.firstDrawReal' : 'head.firstDraw')
  return (
    <button
      type="button"
      className={compact ? 'ws-dock-chart ws-dock-draw' : 'ws-link-button'}
      data-testid={compact ? 'dock-first-draw' : 'head-first-draw'}
      data-running={busy || undefined}
      data-wide={(compact && amount >= 999_500) || undefined}
      title={description}
      onClick={() => {
        // Follow the retirement year again, even after inspecting a later age.
        useWorkspaceUiStore.setState({ withdrawalTab: 'corridor', inspection: null })
        scrollToSection('withdrawal', { focus: true })
      }}
    >
      {compact ? (
        <>
          <span className="ws-dock-heading">{heading}</span>
          <span className="ws-dock-draw-amount">{brief}</span>
          <span className="sr-only">
            {' '}
            {unit}. {brief !== full ? full + ' · ' : ''}
            {description}
          </span>
        </>
      ) : (
        full
      )}
    </button>
  )
}
