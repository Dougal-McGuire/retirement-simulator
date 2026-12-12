'use client'

import { memo } from 'react'
import { useTranslations } from 'next-intl'
import type { CashflowCardProps } from '@/components/charts/CashflowCard'
import { lazyComponent, preloadOnIntent } from '@/components/lazy/lazyComponent'
import { ViewLoading } from '../ViewLoading'
import { useUsableResults } from '@/components/workspace/useUsableResults'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { LazyMount } from '../LazyMount'
import { Skeleton } from '../Skeleton'
import { useWorkspace } from '../WorkspaceProvider'
import { WorkspaceSection } from './WorkspaceSection'
import './cashflow.css'

const CashflowCard = lazyComponent<CashflowCardProps>(
  () => import('@/components/charts/CashflowCard').then((m) => m.CashflowCard),
  () => (
    <ViewLoading view="cashflow">
      <CashflowSkeleton />
    </ViewLoading>
  )
)
export const cashflowIntent = preloadOnIntent(CashflowCard.preload)

/** The Sankey and its table only redraw for a new result (`onEdit` is stable). */
const MemoCashflowCard = memo(CashflowCard)

/** Room the Sankey and the table take once mounted (placeholder height). */
const CASHFLOW_RESERVED_HEIGHT = 1180

/**
 * The card's shape while it waits: the control row, the Sankey (its sentence
 * and plot) and the rows of the table under it.
 */
function CashflowSkeleton() {
  return (
    <div className="ws-cashflow" aria-hidden="true" style={{ height: CASHFLOW_RESERVED_HEIGHT }}>
      <div className="ws-cashflow-controls">
        <Skeleton height={40} width="12rem" />
        <Skeleton height={14} width="10rem" />
      </div>
      <div className="ws-sankey">
        <div className="ws-skeleton-lines">
          <Skeleton height={14} width="80%" />
          <Skeleton height={14} width="45%" />
        </div>
        <Skeleton variant="chart" height={260} style={{ marginTop: 16 }} />
      </div>
      <div className="ws-flowtable-wrap ws-skeleton-lines">
        <Skeleton height={16} width="30%" />
        {[0, 1, 2, 3, 4, 5].map((key) => (
          <Skeleton key={key} height={14} width={key % 3 === 2 ? '70%' : '100%'} />
        ))}
      </div>
    </div>
  )
}

/**
 * Geldfluss (`#cashflow`): the Sankey and its table, mounted when near the
 * viewport. Inside the page's `DeferredResultsScope`: a landing run redraws
 * them after the result bar has committed.
 */
export const CashflowSection = memo(function CashflowSection() {
  const t = useTranslations('workspace')
  const results = useUsableResults()
  const { openEditor } = useWorkspace()
  return (
    <WorkspaceSection id="cashflow" title={t('sections.cashflow.title')}>
      <LazyMount minHeight={CASHFLOW_RESERVED_HEIGHT} fallback={<CashflowSkeleton />}>
        {results ? (
          <SectionBoundary name="chart-cashflow">
            <MemoCashflowCard params={results.params} results={results} onEdit={openEditor} />
          </SectionBoundary>
        ) : (
          <>
            <CashflowSkeleton />
            {/* Not a live region: the result section already says it once. */}
            <p className="sr-only">{t('computing')}</p>
          </>
        )}
      </LazyMount>
    </WorkspaceSection>
  )
})
