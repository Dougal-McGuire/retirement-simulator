'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ChartSpline, SlidersHorizontal, Table2, X } from 'lucide-react'
import { Popover } from '@/components/workspace/Popover'
import { FanRange, type FanRangeProps } from './FanRange'

export type ScaleMode = 'focus' | 'full'

interface FanToolbarProps extends FanRangeProps {
  id: string
  displayReal: boolean
  tableOpen: boolean
  toggleTable: () => void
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
  scaleMode,
  setScaleMode,
  children,
}: FanToolbarProps) {
  const t = useTranslations('simulationCompact.chart')
  const tAssets = useTranslations('assetsChart')
  const tSimulation = useTranslations('simulationChart')
  const firstAge = ages[range.start]
  const lastAge = ages[range.end]
  return (
    <div className="ws-fan-head">
      <div className="ws-fan-heading">
        <h3 id={id} className="ws-fan-title">
          {t('title')}
        </h3>
        {range.zoomed && (
          <button
            type="button"
            data-testid="fan-range-reset"
            className="ws-fan-reset"
            aria-label={t('resetPeriod', { from: firstAge, to: lastAge })}
            title={tAssets('reset')}
            onClick={() => range.chooseWindow('all')}
          >
            {firstAge}–{lastAge} <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      {children}
      {/* Which euros the axis shows; follows the bar's switch. */}
      <span className="ws-fan-unit" data-testid="fan-unit">
        {displayReal ? t('real') : t('nominal')}
      </span>
      <button
        type="button"
        className="ws-icon-button ws-fan-view"
        data-testid="fan-table-toggle"
        title={tableOpen ? t('showChart') : tSimulation('assetTable.toggle')}
        aria-label={tableOpen ? t('showChart') : tSimulation('assetTable.toggle')}
        onClick={toggleTable}
      >
        {tableOpen ? (
          <ChartSpline size={18} aria-hidden="true" />
        ) : (
          <Table2 size={18} aria-hidden="true" />
        )}
      </button>
      <Popover
        label={t('options')}
        className="ws-fan-options"
        testId="fan-options"
        trigger={(props) => (
          <button
            {...props}
            className="ws-icon-button"
            data-testid="fan-options-trigger"
            aria-label={t('options')}
            title={t('options')}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
        )}
      >
        {() => (
          <div className="ws-fan-menu">
            <FanRange range={range} ages={ages} retirementAge={retirementAge} />
            {!tableOpen && (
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
                {scaleMode === 'focus' && <p>{t('focusedScale')}</p>}
              </fieldset>
            )}
          </div>
        )}
      </Popover>
    </div>
  )
}
