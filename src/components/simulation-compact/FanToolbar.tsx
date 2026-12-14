'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ChartSpline, SlidersHorizontal, Table2, X } from 'lucide-react'
import { ChartSizeButton } from '@/components/workspace/ChartViewport'
import { Popover } from '@/components/workspace/Popover'
import { FanRange, type FanRangeProps } from './FanRange'

export type ScaleMode = 'focus' | 'full'

interface FanToolbarProps extends FanRangeProps {
  id: string
  displayReal: boolean
  tableOpen: boolean
  toggleTable: () => void
  hideScale?: boolean
  scaleMode: ScaleMode
  setScaleMode: (mode: ScaleMode) => void
  children: ReactNode
}

export function FanToolbar({
  id,
  displayReal,
  range,
  ages,
  retirementAge,
  tableOpen,
  toggleTable,
  hideScale,
  scaleMode,
  setScaleMode,
  children,
}: FanToolbarProps) {
  const t = useTranslations('simulationCompact.chart')
  return (
    <div className="ws-fan-head">
      <div className="ws-fan-heading">
        <h3 id={id} className="ws-fan-title" tabIndex={-1}>
          {t('title')}
        </h3>
        <RangeReset chart="fan" ages={ages} range={range} />
      </div>
      {children}
      {/* Which euros the axis shows; follows the bar's switch. */}
      <span className="ws-fan-unit" data-testid="fan-unit">
        {displayReal ? t('real') : t('nominal')}
      </span>
      <ChartActions
        chart="fan"
        {...{
          range,
          ages,
          retirementAge,
          tableOpen,
          toggleTable,
          scaleMode,
          setScaleMode,
          hideScale,
        }}
        focusHint={t('focusedScale')}
      />
    </div>
  )
}

type Chart = 'fan' | 'corridor'

export function RangeReset({
  chart,
  ages,
  range,
}: { chart: Chart } & Pick<FanRangeProps, 'ages' | 'range'>) {
  const t = useTranslations('simulationCompact.chart')
  const tAssets = useTranslations('assetsChart')
  const firstAge = ages[range.start]
  const lastAge = ages[range.end]
  if (!range.zoomed) return null
  return (
    <button
      type="button"
      data-testid={`${chart}-range-reset`}
      className="ws-fan-reset"
      aria-label={t('resetPeriod', { from: firstAge, to: lastAge })}
      title={tAssets('reset')}
      onClick={() => range.chooseWindow('all')}
    >
      {firstAge}–{lastAge} <X size={15} aria-hidden="true" />
    </button>
  )
}

interface ActionsProps extends Omit<FanToolbarProps, 'id' | 'displayReal' | 'children'> {
  chart: Chart
  focusHint: string
}

/** Both year charts offer the same scale, period and table controls. */
export function ChartActions({
  chart,
  focusHint,
  range,
  ages,
  retirementAge,
  tableOpen,
  toggleTable,
  hideScale,
  scaleMode,
  setScaleMode,
}: ActionsProps) {
  const t = useTranslations('simulationCompact.chart')
  const tAssets = useTranslations('assetsChart')
  const tSimulation = useTranslations('simulationChart')
  const showChart = chart === 'fan' ? t('showChart') : t('showSpendingChart')
  const showTable =
    chart === 'fan' ? tSimulation('assetTable.toggle') : tSimulation('spendingTable.toggle')
  return (
    <>
      <button
        type="button"
        className="ws-icon-button ws-fan-view"
        data-testid={`${chart}-table-toggle`}
        title={tableOpen ? showChart : showTable}
        aria-label={tableOpen ? showChart : showTable}
        onClick={toggleTable}
      >
        {tableOpen ? (
          <ChartSpline size={18} aria-hidden="true" />
        ) : (
          <Table2 size={18} aria-hidden="true" />
        )}
      </button>
      <ChartSizeButton chart={chart} />
      <Popover
        reveal
        label={t('options')}
        className="ws-fan-options"
        testId={`${chart}-options`}
        trigger={(props) => (
          <button
            {...props}
            className="ws-icon-button"
            data-testid={`${chart}-options-trigger`}
            aria-label={t('options')}
            title={t('options')}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
        )}
      >
        {() => (
          <div className="ws-fan-menu">
            <FanRange
              range={range}
              ages={ages}
              retirementAge={retirementAge}
              phases={chart === 'fan'}
            />
            {!tableOpen && !hideScale && (
              <fieldset className="ws-fan-scale">
                <legend>{t('scale')}</legend>
                <div className="ws-segmented">
                  {(['full', 'focus'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={scaleMode === mode}
                      onClick={() => setScaleMode(mode)}
                    >
                      {tAssets(`scale.${mode}`)}
                    </button>
                  ))}
                </div>
                {scaleMode === 'focus' && <p>{focusHint}</p>}
              </fieldset>
            )}
          </div>
        )}
      </Popover>
    </>
  )
}
