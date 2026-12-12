'use client'

import { memo, useLayoutEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'

const percentiles = ['p10', 'p20', 'p50', 'p80', 'p90'] as const
export type FanPercentiles = Record<(typeof percentiles)[number], readonly number[]>
const columnGroup = { p10: 'outer', p20: 'inner', p50: 'median', p80: 'inner', p90: 'outer' }

interface FanYearTableProps {
  ages: readonly number[]
  values: FanPercentiles
  savedAt: (age: number) => number | null
  hasSaved: boolean
  height?: number
  active: number | null
  onSelect: (year: number) => void
}

/** The plot's text equivalent stays in the document even with the table
 * closed. Hovering over the plot must not reformat all these cells. */
export const FanYearTable = memo(function FanYearTable({
  ages,
  values,
  savedAt,
  hasSaved,
  height,
  active,
  onSelect,
}: FanYearTableProps) {
  const t = useTranslations('simulationChart.assetTable')
  const chart = useTranslations('simulationCompact.chart')
  const money = useMoney()
  const viewport = useRef<HTMLDivElement>(null)
  const current = useRef<HTMLTableRowElement>(null)
  const wasOpen = useRef(false)
  const focusRow = useRef(false)

  useLayoutEffect(() => {
    const region = viewport.current
    const row = current.current
    if (!region || !row || active === null) {
      wasOpen.current = false
      return
    }
    const header = region.querySelector('thead')?.offsetHeight ?? 0
    const top = row.offsetTop - region.scrollTop
    if (!wasOpen.current || top < header || top + row.offsetHeight > region.clientHeight) {
      const before = Math.floor(
        (region.clientHeight - header - row.offsetHeight) / (2 * row.offsetHeight)
      )
      region.scrollTop = row.offsetTop - header - Math.max(0, before) * row.offsetHeight
    }
    if (!wasOpen.current) {
      // On phones, keep the median in sight alongside the sticky age.
      const median = row.querySelector<HTMLElement>('.ws-chart-table-strong')
      if (median)
        region.scrollLeft = Math.max(
          0,
          median.offsetLeft + median.offsetWidth - region.clientWidth + 8
        )
    }
    wasOpen.current = true
    if (focusRow.current) {
      focusRow.current = false
      row.querySelector('button')?.focus({ preventScroll: true })
    }
  }, [active, ages])

  return (
    <div
      ref={viewport}
      className="ws-chart-table"
      data-testid="fan-table"
      style={height ? { height: height + 20 } : undefined}
      role="region"
      aria-label={t('caption')}
      tabIndex={0}
      hidden={active === null}
    >
      <table>
        <caption className="sr-only">{t('caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('headers.age')}</th>
            {percentiles.map((key) => (
              <th key={key} scope="col" className="ds-num" data-values={columnGroup[key]}>
                {key === 'p50' ? chart('medianShort') : key.toUpperCase()}
              </th>
            ))}
            {hasSaved && (
              <th className="ds-num" scope="col" data-values="saved" title={chart('savedMedian')}>
                {chart('saved')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {ages.map((age, index) => {
            const saved = savedAt(age)
            const selected = index === active
            return (
              <tr
                key={age}
                ref={selected ? current : undefined}
                aria-current={selected || undefined}
              >
                <th scope="row">
                  <button
                    type="button"
                    aria-label={chart('inspectAge', { age })}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onSelect(age)}
                    onKeyDown={(event) => {
                      const jumps: Record<string, number> = {
                        ArrowDown: index + 1,
                        ArrowUp: index - 1,
                        PageDown: index + 5,
                        PageUp: index - 5,
                        Home: 0,
                        End: ages.length - 1,
                      }
                      if (!Object.hasOwn(jumps, event.key)) return
                      event.preventDefault()
                      const next = Math.max(0, Math.min(ages.length - 1, jumps[event.key]))
                      if (next !== index) {
                        focusRow.current = true
                        onSelect(ages[next])
                      }
                    }}
                  >
                    {age}
                  </button>
                </th>
                {percentiles.map((key) => (
                  <td
                    key={key}
                    data-values={columnGroup[key]}
                    className={key === 'p50' ? 'ds-num ws-chart-table-strong' : 'ds-num'}
                  >
                    {money.full(values[key][index])}
                  </td>
                ))}
                {hasSaved && (
                  <td className="ds-num" data-values="saved">
                    {saved === null ? '—' : money.full(saved)}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
})
