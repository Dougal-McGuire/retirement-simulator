import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

/** One announcement while deferred code arrives. The chart or table
 * skeleton reserves its own space. Computation has a separate status. */
export function ViewLoading({
  view,
  children,
}: {
  view: 'cashflow' | 'levers' | 'compare' | 'age'
  children: ReactNode
}) {
  const t = useTranslations('workspace')
  return (
    <div data-testid={`loading-${view}`} className="ws-view-loading">
      <span role="status">{t('loadingView')}</span>
      {children}
    </div>
  )
}
