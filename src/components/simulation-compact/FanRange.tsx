'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { ageWindow, type AgeWindow } from '@/components/charts/chartRange'

/**
 * A changed chart range brings the reader into the range. Conversely, an
 * explicit year from the ledger takes priority over an old zoom. Never show
 * one year on the chart while linking to a different one in the ledger.
 */
export function useFanRange(
  ages: readonly number[],
  retirementAge: number,
  selection: number | null,
  setSelection: (age: number | null) => void,
  resume?: { initial: AgeWindow; loading: boolean }
) {
  const [view, setView] = useState<AgeWindow>(resume?.initial ?? 'all')
  const picked = typeof selection === 'number' && ages.includes(selection) ? selection : null
  const age = picked ?? retirementAge
  const { startIndex: start, endIndex: end } = ageWindow(view, ages, retirementAge)
  const zoomed = start > 0 || end < ages.length - 1
  // A plan with a wider horizon can finish last. Keep the requested
  // window until the complete set of ages is available.
  if (!resume?.loading && view !== 'all' && (!zoomed || age < ages[start] || age > ages[end])) {
    setView('all')
  }

  function chooseWindow(next: AgeWindow) {
    const { startIndex, endIndex } = ageWindow(next, ages, retirementAge)
    const from = ages[startIndex]
    const to = ages[endIndex]
    if (age < from || age > to) {
      // Return to following retirement if that is a valid anchor here.
      setSelection(
        retirementAge >= from && retirementAge <= to ? null : Math.min(to, Math.max(from, age))
      )
    }
    setView(next)
  }

  return { view, chooseWindow, start, end, zoomed, picked, setSelection }
}

export interface FanRangeProps {
  range: ReturnType<typeof useFanRange>
  ages: readonly number[]
  retirementAge: number
}

export function FanRange({
  range,
  ages,
  retirementAge,
  phases = true,
}: FanRangeProps & { phases?: boolean }) {
  const t = useTranslations('simulationCompact.chart')
  const { view, chooseWindow, start, end } = range
  const first = ages[0]
  const last = ages[ages.length - 1]
  const from = ages[start]
  const to = ages[end]
  if (ages.length < 3) return null

  return (
    <>
      <fieldset className="ws-fan-period">
        <legend>{t('period')}</legend>
        <div className="ws-chart-brush">
          {(['from', 'to'] as const).map((edge) => (
            <label key={edge}>
              {t(edge)}
              <input
                type="range"
                min={first}
                max={last}
                aria-label={t(edge === 'from' ? 'fromAge' : 'toAge')}
                aria-valuemin={edge === 'from' ? first : from + 1}
                aria-valuemax={edge === 'to' ? last : to - 1}
                value={edge === 'from' ? from : to}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  chooseWindow(
                    edge === 'from'
                      ? { from: Math.min(value, to - 1), to }
                      : { from, to: Math.max(value, from + 1) }
                  )
                }}
              />
              <strong aria-hidden="true">{edge === 'from' ? from : to}</strong>
            </label>
          ))}
        </div>
      </fieldset>
      {phases && (
        <div className="ws-segmented" role="group" aria-label={t('period')}>
          {(['all', 'work', 'retirement'] as const).map((phase) => {
            const unavailable =
              (phase === 'work' && retirementAge <= first + 1) ||
              (phase === 'retirement' && retirementAge >= last)
            return (
              <button
                type="button"
                key={phase}
                disabled={unavailable}
                aria-pressed={view === phase}
                onClick={() => chooseWindow(phase)}
              >
                {t(phase)}
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}
