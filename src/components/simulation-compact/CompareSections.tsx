'use client'

import { useTranslations } from 'next-intl'
import { ChevronDown, ChartSpline, Wallet, SlidersHorizontal, Columns2 } from 'lucide-react'
import { useComparisonPlace, rememberComparisonJump } from './comparisonPlace'
import { Popover } from '@/components/workspace/Popover'

/** These are places in the current comparison. Do not select a plan,
 * change the working chart year or add a step to Back. */
function jump(id: string) {
  const heading = document.getElementById(id)
  if (!heading) return
  if (id === 'compare-title') {
    window.scrollTo({ top: 0, behavior: 'instant' })
  } else {
    const section = heading.closest('.compare-body > *') ?? heading
    section.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  heading.focus({ preventScroll: true })
  rememberComparisonJump(id)
}

export function CompareSections({ plans, calculating }: { plans: number; calculating: boolean }) {
  useComparisonPlace(calculating, jump)
  const t = useTranslations('simulationCompact.compare')
  const chart = useTranslations('simulationCompact.chart')
  const items = [
    { id: 'compare-title', name: t('jumpTop'), icon: Columns2 },
    ...(plans ? [{ id: 'compare-assets-title', name: chart('title'), icon: ChartSpline }] : []),
    ...(plans > 1 ? [{ id: 'compare-spending-title', name: t('jumpSpending'), icon: Wallet }] : []),
    { id: 'compare-inputs-title', name: t('inputs'), icon: SlidersHorizontal },
  ]
  return (
    <Popover
      kind="menu"
      className="compare-title"
      testId="compare-jump-menu"
      label={t('jump')}
      align="start"
      trigger={(props) => (
        <h2 id="compare-title" tabIndex={-1} aria-label={t('title')}>
          <button {...props} className="compare-jump" data-testid="compare-jump">
            <span className="compare-jump-long">{t('title')}</span>
            <span className="compare-jump-short">{t('jumpShort')}</span>
            <span className="sr-only"> · {t('jump')}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </h2>
      )}
    >
      {(close) =>
        items.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="ws-menu-item"
            role="menuitem"
            onClick={() => {
              close()
              jump(id)
            }}
          >
            <Icon size={16} aria-hidden="true" />
            {name}
          </button>
        ))
      }
    </Popover>
  )
}
