'use client'

import { useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import type { YearDifferences } from './differencesByAge'
import type { YearCursor } from './useYearCursor'
import { YearColumns } from './YearStepper'
import './year-difference-plot.css'

interface Props {
  testId: string
  bars: YearCursor
  label: string
  valueText: string
  changes: YearDifferences
}

/** Plot signed euro differences on both sides of zero. The same pointer and
 * keyboard interaction works for asset balances and monthly spending. */
export function YearDifferencePlot({ testId, bars, label, valueText, changes }: Props) {
  const money = useMoney()
  const t = useTranslations('workspace.year')
  const { amounts, above, below } = changes
  const { ages, index: i } = bars
  const span = above + below
  const zero = span ? (100 * above) / span : 50
  const preview = bars.preview === null ? null : amounts[bars.preview]
  // Keep the zero label. Drop the shorter side's label if it would
  // collide with zero on an 84px plot. The largest gap always has a label.
  const tick = (value: number) =>
    Math.abs(value) < 100_000
      ? money.signed(value)
      : (value > 0 ? '+' : '−') + money.axis(Math.abs(value))
  return (
    <div className="ws-difference-chart">
      <div className="ws-difference-scale" data-testid={testId + '-scale'} aria-hidden="true">
        {above > 0 && zero >= 24 && <span>{tick(above)}</span>}
        <span style={{ top: zero + '%' }}>{money.full(0)}</span>
        {below > 0 && zero <= 76 && <span style={{ top: '100%' }}>{tick(-below)}</span>}
      </div>
      <div
        className="ws-difference-plot"
        data-testid={testId}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={ages[0]}
        aria-valuemax={ages[bars.last]}
        aria-valuenow={bars.age}
        aria-valuetext={valueText}
        {...bars.events}
        onPointerMove={(event) => {
          // Revealing the panel can move it under a stationary mouse.
          if (
            event.pointerType === 'mouse' &&
            !event.buttons &&
            !event.movementX &&
            !event.movementY
          )
            return
          bars.events.onPointerMove(event)
        }}
      >
        <span className="ws-difference-zero" aria-hidden="true" style={{ top: zero + '%' }} />
        <YearColumns reader={bars}>
          {(index) => {
            const amount = amounts[index]
            if (amount === null) return <span data-missing />
            return (
              <span
                className="ws-difference-bar"
                data-sign={Math.sign(amount)}
                style={{
                  top: zero - (100 * Math.max(0, amount)) / (span || 1) + '%',
                  height: (100 * Math.abs(amount)) / (span || 1) + '%',
                }}
              />
            )
          }}
        </YearColumns>
        {bars.preview !== null && bars.preview !== i && (
          <span
            className="ws-difference-preview"
            aria-hidden="true"
            style={bars.preview < bars.last / 2 ? { right: 4 } : { left: 4 }}
          >
            {t('age', { age: ages[bars.preview] })} ·{' '}
            {preview === null ? '—' : money.signed(preview)}
          </span>
        )}
      </div>
    </div>
  )
}
