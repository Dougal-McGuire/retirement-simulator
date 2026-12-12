'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronDown } from 'lucide-react'
import { useMoney } from '@/lib/hooks/useMoney'
import { Popover } from '@/components/workspace/Popover'
import { YearCashflowLink } from '@/components/workspace/YearStepper'
import type { FanGeometry } from './fanGeometry'
import { useYearCursor } from '@/components/workspace/useYearCursor'
import { FanAgePicker, FanPlot } from './FanTimeline'
import { FanYearTable, type FanPercentiles } from './FanYearTable'

interface FanYearReaderProps {
  ages: readonly number[]
  selectedAge: number | null
  setSelection: (age: number | null) => void
  retirementAge: number
  pensionAge?: number
  values: FanPercentiles
  tableOpen: boolean
  hasSaved: boolean
  savedAt: (age: number) => number | null
  geometry: FanGeometry
  height?: number
  children: ReactNode
}

/** The plot and the accessible table are expensive to format. Pointer
 * previews stay here, so neither of them nor the ledger redraws on hover. */
export function FanYearReader({
  ages,
  selectedAge,
  setSelection,
  retirementAge,
  pensionAge,
  values,
  savedAt,
  geometry,
  height,
  children,
  tableOpen,
  hasSaved,
}: FanYearReaderProps) {
  const t = useTranslations('workspace.year')
  const tt = useTranslations('assetsChart.tooltip')
  const chart = useTranslations('simulationCompact.chart')
  const money = useMoney()
  const reader = useYearCursor(ages, selectedAge, retirementAge, setSelection)
  if (ages.length === 0) return null
  const { age, index } = reader
  const median = money.full(values.p50[index])
  const low = values.p10[index]
  const high = values.p90[index]
  function details(i: number) {
    const saved = savedAt(ages[i])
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
          {saved !== null && (
            <div className="ws-chart-tooltip-saved">
              <dt>{chart('savedMedian')}</dt>
              <dd>{money.full(saved)}</dd>
            </div>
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
        valueText={t('value', { age, median, low: money.full(low), high: money.full(high) })}
        geometry={geometry}
        height={height}
        details={details}
        dots={[{ value: values.p50[reader.cursor] }]}
      >
        {children}
      </FanPlot>
      <FanYearTable
        ages={ages}
        values={values}
        savedAt={savedAt}
        hasSaved={hasSaved}
        height={height}
        active={tableOpen ? index : null}
        onSelect={setSelection}
      />
      <div className="ws-year-reader">
        <FanAgePicker reader={reader} pensionAge={pensionAge} />
        <Popover
          label={t('age', { age })}
          className="ws-year-median"
          trigger={(props) => (
            <button {...props}>
              <span>
                {t('median')} <ChevronDown size={14} aria-hidden="true" />
              </span>
              <strong data-testid="year-median">{median}</strong>
            </button>
          )}
        >
          {() => details(index)}
        </Popover>
        <span className="ws-year-range">
          <span>{t('range')}</span>
          <strong>
            {money.compact(low)} – {money.compact(high)}
          </strong>
        </span>
        <YearCashflowLink age={age} />
      </div>
    </>
  )
}
