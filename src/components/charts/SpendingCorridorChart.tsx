'use client'

import { memo, useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import type { SpendingCorridorPoint } from '@/lib/simulation/spendingCorridor'
import { FanAgePicker } from '@/components/simulation-compact/FanTimeline'
import { useFanRange } from '@/components/simulation-compact/FanRange'
import { ChartViewport, useChartExpanded } from '@/components/workspace/ChartViewport'
import { ChartActions, RangeReset } from '@/components/simulation-compact/FanToolbar'
import { CorridorTable, type CorridorGroup } from './CorridorTable'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import { useYearSelection, YearCashflowLink } from '@/components/workspace/YearStepper'
import { corridorPlot, corridorRate, type CorridorScale } from './corridorPlot'
import { CorridorSale } from './CorridorSale'
import { CorridorReadings, useCorridorColumns } from './CorridorReadings'
import { CorridorGraph } from './CorridorGraph'
import './spending-corridor.css'

export interface SpendingCorridorChartProps {
  points: SpendingCorridorPoint[]
  currentAge: number
  retirementAge: number
  pensionAge?: number
  hasFloor: boolean
  hasCeiling: boolean
  title: ReactNode
}

/** Keep the selected year's sale by the controls in the workspace.
 * In the expanded view the graph or table comes first, including in
 * the keyboard order, so its full height is available in landscape. */
function CorridorContent({ sale, children }: { sale: ReactNode; children: ReactNode }) {
  const expanded = useChartExpanded()
  return (
    <>
      {!expanded && sale}
      {children}
      {expanded && sale}
    </>
  )
}

/** Paid spending and the rule's bounds by retirement year. A pre-retirement
 * selection in another view is left alone until a year is picked here. */
export const SpendingCorridorChart = memo(function SpendingCorridorChart({
  points,
  currentAge,
  retirementAge,
  pensionAge,
  hasFloor,
  hasCeiling,
  title,
}: SpendingCorridorChartProps) {
  const t = useTranslations('withdrawalPlanner.corridor')
  const spending = useTranslations('spendingChart.legend')
  const { selection, setSelection } = useYearSelection()
  const ages = useMemo(() => points.map((p) => p.age), [points])
  const range = useFanRange(
    ages,
    retirementAge,
    typeof selection === 'number' ? selection : null,
    setSelection
  )
  const { start, end } = range
  const years = useMemo(() => ages.slice(start, end + 1), [ages, start, end])
  const visible = useMemo(() => points.slice(start, end + 1), [points, start, end])
  const [scaleMode, setScaleMode] = useState<CorridorScale>('focus')
  const [tableOpen, setTableOpen] = useState(false)
  const [columns, setColumns] = useState<CorridorGroup>('spending')
  const rate = corridorRate(points)
  const plot = useMemo(() => corridorPlot(visible, rate, scaleMode), [visible, rate, scaleMode])
  const reader = useYearCursor(years, range.picked, retirementAge, setSelection)
  const selected = visible[reader.index]
  const { primary, detail, all } = useCorridorColumns(points, rate, hasFloor, hasCeiling)
  // Size the value columns for the whole window so a large late-year
  // amount cannot move the plot under a finger mid-scrub.
  const largeAmounts = visible.some((p) => p.spending_p90 >= 99_999.5)
  const largeSale = visible.some(({ sale }) => sale && sale.gross >= 999_999.995)
  if (!selected) return <p>{t('empty')}</p>

  return (
    <ChartViewport title={t('title')}>
      <div className="ws-withdrawal-chart ws-corridor" data-testid="spending-corridor-chart">
        <div className="ws-corridor-toolbar">
          {title}
          {range.zoomed && (
            <div className="ws-corridor-zoom">
              <RangeReset chart="corridor" ages={ages} range={range} />
            </div>
          )}
          <div className="ws-corridor-actions">
            <ChartActions
              chart="corridor"
              ages={ages}
              retirementAge={retirementAge}
              range={range}
              tableOpen={tableOpen}
              toggleTable={() => {
                reader.cancel()
                setTableOpen((open) => !open)
              }}
              scaleMode={scaleMode}
              setScaleMode={setScaleMode}
              focusHint={t('reader.focusHint')}
            />
          </div>
        </div>
        <div className="ws-corridor-reader" data-large={largeAmounts || undefined}>
          <FanAgePicker reader={reader} currentAge={currentAge} pensionAge={pensionAge} />
          <CorridorReadings columns={primary} point={selected} />
          <YearCashflowLink age={selected.age} testId="corridor-cashflow" />
        </div>
        <CorridorContent
          sale={
            selected.sale && (
              <CorridorSale age={selected.age} sale={selected.sale} wide={largeSale} />
            )
          }
        >
          {tableOpen ? (
            <CorridorTable
              columns={all}
              points={visible}
              reader={reader}
              picked={columns}
              setPicked={setColumns}
            />
          ) : (
            <CorridorGraph
              plot={plot}
              reader={reader}
              points={visible}
              rate={rate}
              columns={all}
              pensionAge={pensionAge}
            />
          )}
        </CorridorContent>
        <CorridorReadings columns={detail} point={selected} />
        <div className="ws-corridor-notes">
          {!tableOpen && plot.clipped && (
            <button
              type="button"
              className="ws-corridor-clipped"
              data-testid="corridor-clipped"
              onClick={() => setScaleMode('full')}
            >
              {t('reader.clipped')}
            </button>
          )}
          <details
            className="ws-withdrawal-disclosure"
            onToggle={({ currentTarget }) => {
              if (currentTarget.open)
                currentTarget.scrollIntoView({ block: 'nearest', behavior: 'instant' })
            }}
          >
            <summary>{t('reader.explain')}</summary>
            <p className="ws-withdrawal-caption">
              {t('reader.band')}
              {detail.some((col) => col.key === 'income') && <> {t('reader.means')}</>}
            </p>
            {!hasFloor && <p className="ws-withdrawal-caption">{t('noFloorHint')}</p>}
            {primary.some((col) => col.key === 'rate') && (
              <p className="ws-withdrawal-caption">
                {rate === 'ruleWithdrawalRate' ? spending('note') : t('reader.grossNote')}
              </p>
            )}
          </details>
        </div>
      </div>
    </ChartViewport>
  )
})
