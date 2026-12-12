'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, ChartColumn, ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { YearColumns } from '@/components/workspace/YearStepper'
import { useYearCursor, type YearCursor } from '@/components/workspace/useYearCursor'
import { useMoney } from '@/lib/hooks/useMoney'
import type { AssetDifferences } from './assetDifferences'
import './year-changes.css'

type Props = {
  changes: AssetDifferences
  current: readonly number[]
  reader: YearCursor
}

export function YearChanges(props: Props) {
  const { reader, changes } = props
  const t = useTranslations('workspace.year')
  const money = useMoney()
  const [open, setOpen] = useState(false)
  const id = useId()
  const delta = changes.amounts[reader.index]
  const amount = delta === null ? '—' : money.signed(delta)
  const short =
    delta === null || Math.abs(delta) < 1000
      ? amount
      : (delta > 0 ? '+' : '') + money.compact(delta)
  const label = (value: string) =>
    delta === null
      ? t('change') + ' — ' + t('missingAt', { age: reader.age })
      : t('changeAt', { age: reader.age, amount: value })

  return (
    <>
      <button
        type="button"
        className="ws-year-change"
        data-testid="year-change"
        aria-label={label(short)}
        title={label(amount)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <span>
          <ChartColumn aria-hidden="true" size={14} />
          {t('change')}
          <ChevronDown aria-hidden="true" size={14} />
        </span>
        <strong data-sign={Math.sign(delta ?? 0)} aria-hidden="true">
          {short}
        </strong>
      </button>
      {open && <DifferenceHistory id={id} {...props} />}
    </>
  )
}

/** Compare medians at matching ages, with a single scale on both sides
 * of zero. The cursor previews here and commits to the chart and ledger. */
function DifferenceHistory({ changes, current, reader, id }: Props & { id: string }) {
  const t = useTranslations('workspace.year')
  const money = useMoney()
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [])

  const { ages, age, setSelection, retirementAge } = reader
  const bars = useYearCursor(ages, age, retirementAge, setSelection, 'bars')
  const { above, below, amounts, saved, peak } = changes
  const span = above + below
  const zero = span ? (100 * above) / span : 50
  const i = bars.index
  const preview = bars.preview === null ? null : amounts[bars.preview]
  const previous = saved[i]
  const delta = amounts[i]
  const noCommonYears = saved.every((value) => value === null)
  const value = (index: number) => {
    const before = saved[index]
    const amount = amounts[index]
    return amount === null || before === null
      ? t('missingAt', { age: ages[index] })
      : t('changeValues', {
          age: ages[index],
          current: money.full(current[index]),
          saved: money.full(before),
          amount: money.signed(amount),
        })
  }
  return (
    <div className="ws-year-differences" id={id} ref={panel}>
      <div className="ws-difference-head">
        <h4>{t('mediansAt', { age: ages[i] })}</h4>
        {peak !== null && (
          <button
            type="button"
            data-testid="difference-peak"
            onClick={() => {
              bars.cancel()
              setSelection(peak)
            }}
          >
            {t('largest', { age: peak })}
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <dl>
        <div>
          <dt>{t('saved')}</dt>
          <dd data-testid="difference-saved">{previous === null ? '—' : money.full(previous)}</dd>
        </div>
        <div>
          <dt>{t('draft')}</dt>
          <dd data-testid="difference-current">{money.full(current[i])}</dd>
        </div>
        <div>
          <dt>{t('change')}</dt>
          <dd data-testid="difference-amount" data-sign={Math.sign(delta ?? 0)}>
            {delta === null ? '—' : money.signed(delta)}
          </dd>
        </div>
      </dl>
      {noCommonYears ? (
        <p>{t('noOverlap')}</p>
      ) : (
        <>
          <div
            className="ws-difference-plot"
            data-testid="year-differences"
            role="slider"
            tabIndex={0}
            aria-label={t('compareByAge')}
            aria-valuemin={ages[0]}
            aria-valuemax={ages[bars.last]}
            aria-valuenow={bars.age}
            aria-valuetext={value(bars.index)}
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
          {saved.includes(null) && <p className="ws-difference-note">{t('missingYears')}</p>}
          {span === 0 && <p>{t('same')}</p>}
        </>
      )}
    </div>
  )
}
