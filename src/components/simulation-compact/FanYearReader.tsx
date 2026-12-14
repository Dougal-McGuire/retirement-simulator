'use client'

import { useRef, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown } from 'lucide-react'
import { useMoney } from '@/lib/hooks/useMoney'
import { Popover } from '@/components/workspace/Popover'
import { YearCashflowLink } from '@/components/workspace/YearStepper'
import { FAN_H, type FanGeometry } from './fanGeometry'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import { FanValuePin } from './FanValuePin'
import { FanAgePicker, FanPlot } from './FanTimeline'
import { FanYearTable, type FanPercentiles } from './FanYearTable'
import type { YearDifferences } from '@/components/workspace/differencesByAge'
import { YearChanges } from './YearChanges'

export type AssetBand = 'outer' | 'inner'

interface FanYearReaderProps {
  band: AssetBand
  ages: readonly number[]
  selectedAge: number | null
  setSelection: (age: number | null) => void
  currentAge: number
  retirementAge: number
  pensionAge?: number
  values: FanPercentiles
  tableOpen: boolean
  changes: YearDifferences | null
  geometry: FanGeometry
  height?: number
  children: ReactNode
}

/** The plot and the accessible table are expensive to format. Pointer
 * previews stay here, so neither of them nor the ledger redraws on hover. */
export function FanYearReader({
  band,
  ages,
  selectedAge,
  setSelection,
  currentAge,
  retirementAge,
  pensionAge,
  values,
  changes,
  geometry,
  height,
  children,
  tableOpen,
}: FanYearReaderProps) {
  const t = useTranslations('workspace.year')
  const tt = useTranslations('assetsChart.tooltip')
  const chart = useTranslations('simulationCompact.chart')
  const money = useMoney()
  const reader = useYearCursor(ages, selectedAge, retirementAge, setSelection)
  const amount = useRef<HTMLElement>(null)
  if (ages.length === 0) return null
  const { age, index } = reader
  const median = money.full(values.p50[index])
  const count = band === 'inner' ? 6 : 8
  const lower = band === 'inner' ? values.p20 : values.p10
  const upper = band === 'inner' ? values.p80 : values.p90
  const low = lower[index]
  const high = upper[index]
  const value = t('value', { age, median, count, low: money.full(low), high: money.full(high) })
  // Hover previews the band at the cursor. The values in the reader only
  // follow a selected age, just like the median and the cash-flow link.
  const top = geometry.y(upper[reader.cursor])
  const bottom = geometry.y(lower[reader.cursor])
  const saved = changes?.saved[index] ?? null
  const delta = changes?.amounts[index] ?? null
  const difference =
    saved === null || delta === null
      ? t('outside')
      : t('savedChange', { saved: money.full(saved), amount: money.signed(delta) })
  function details(i: number) {
    const saved = changes?.saved[i] ?? null
    const delta = changes?.amounts[i] ?? null
    return (
      <div className="ws-year-values">
        <strong>{tt('label', { age: ages[i] })}</strong>
        <dl>
          {(['p90', 'p80', 'p50', 'p20', 'p10'] as const).map((percentile) => (
            <div key={percentile}>
              <dt>{tt(percentile === 'p50' ? 'median' : percentile)}</dt>
              <dd>{money.full(values[percentile][i])}</dd>
            </div>
          ))}
          {changes && (
            <>
              <div className="ws-chart-tooltip-saved">
                <dt>{chart('savedMedian')}</dt>
                <dd>{saved === null ? '—' : money.full(saved)}</dd>
              </div>
              <div>
                <dt>{t('change')}</dt>
                <dd data-sign={Math.sign(delta ?? 0)} data-testid="year-change-detail">
                  {delta === null ? '—' : money.signed(delta)}
                </dd>
              </div>
            </>
          )}
        </dl>
      </div>
    )
  }

  return (
    <>
      <FanPlot
        reader={reader}
        tableOpen={tableOpen}
        label={t('slider')}
        valueText={changes ? value + ' ' + difference : value}
        geometry={geometry}
        height={height}
        details={details}
        dots={[{ value: values.p50[reader.cursor] }]}
      >
        {children}
        {bottom > top && (
          <span
            className="ws-asset-whisker"
            data-testid="fan-band-marker"
            aria-hidden="true"
            style={{
              left: geometry.agePct(ages[reader.cursor]),
              top: (100 * top) / FAN_H + '%',
              height: (100 * (bottom - top)) / FAN_H + '%',
            }}
          />
        )}
        <FanValuePin
          amount={amount}
          geometry={geometry}
          age={age}
          median={values.p50[index]}
          dragging={reader.dragging}
          preview={reader.preview !== null || tableOpen}
        />
      </FanPlot>
      <FanYearTable
        ages={ages}
        values={values}
        changes={changes}
        height={height}
        active={tableOpen ? index : null}
        onSelect={setSelection}
      />
      <div className="ws-year-reader" data-compare={changes ? true : undefined}>
        <FanAgePicker reader={reader} currentAge={currentAge} pensionAge={pensionAge} />
        <Popover
          label={t('age', { age })}
          className="ws-year-median"
          trigger={(props) => (
            <button {...props}>
              <span>
                {t('median')} <ChevronDown size={14} aria-hidden="true" />
              </span>
              <strong ref={amount} data-testid="year-median">
                {median}
              </strong>
            </button>
          )}
        >
          {() => details(index)}
        </Popover>
        <span className="ws-year-range" data-testid="year-range">
          <span className="ws-year-full-label">{t('range', { count })}</span>
          {changes && <span className="ws-year-short-label">{t('rangeShort', { count })}</span>}
          <strong>
            {money.compact(low)} – {money.compact(high)}
          </strong>
        </span>
        {changes && <YearChanges changes={changes} current={values.p50} reader={reader} />}
        <YearCashflowLink age={age} />
      </div>
    </>
  )
}
