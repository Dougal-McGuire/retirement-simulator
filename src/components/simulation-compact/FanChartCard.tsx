'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ChartViewport } from '@/components/workspace/ChartViewport'
import { FanYearReader, type AssetBand } from './FanYearReader'
import { differencesByAge } from '@/components/workspace/differencesByAge'
import { useFanRange } from './FanRange'
import { FanToolbar, type ScaleMode } from './FanToolbar'
import type { SimulationResults } from '@/types'
import { useYearSelection } from '@/components/workspace/YearStepper'
import { useMoney } from '@/lib/hooks/useMoney'
import { mainPension } from '@/lib/insights/ledger'
import {
  buildFanGeometry,
  FAN_H,
  FAN_W,
  GHOST_OUTLINE_OPACITY,
  seriesPeak,
  sliceByAge,
} from './fanGeometry'

interface FanChartCardProps {
  results: SimulationResults
  /** Which pre-computed series to draw; the switch lives in the bar. */
  displayReal: boolean
  /** Plot height in px. Without it the plot takes `--ws-fan-plot-h` from CSS. */
  height?: number
  /**
   * The saved plan's result while the plan has unsaved changes: drawn under
   * the draft as a dashed median and a thin outline of its outer band.
   */
  ghost?: SimulationResults | null
  /**
   * Keep the value axis where it is (the plan is dirty): the scale covers
   * the draft and the ghost and only ever grows, so an edit moves the fan,
   * not the axis. It re-fits when this turns false (save, discard).
   */
  holdScale?: boolean
}

/**
 * The peak a held scale has seen. While `hold` is true the returned value
 * never shrinks; it grows (with some headroom, so the next small step fits
 * too) when the chart needs more, and starts over when `key` changes — a
 * different zoom, scale mode or € unit is a different axis.
 */
export function useHeldPeak(needed: number, hold: boolean, key: string): number {
  const [held, setHeld] = useState<{ key: string; peak: number } | null>(null)
  let next = held
  if (!hold) next = null
  else if (!held || held.key !== key) next = { key, peak: needed }
  else if (needed > held.peak) next = { key, peak: needed * 1.12 }
  // Derived state updated during render ("storing information from previous
  // renders"): the scale must be right in the frame that draws the new fan.
  if (next !== held) setHeld(next)
  return next ? next.peak : needed
}

const percentilesOf = (results: SimulationResults, displayReal: boolean) =>
  (displayReal ? results.assetPercentilesReal : undefined) ?? results.assetPercentiles

/**
 * The asset fan of the head: the band of 8 in 10 paths, the band of 6 in 10
 * and the median. While the plan is dirty the saved plan stays on the chart
 * as a ghost (dashed median, outline of its outer band), on a value axis that
 * holds still, so every edit shows the old and the new future. Markers name
 * the retirement start and the pension start on the age axis.
 *
 * The table shares the chart’s year and footprint. Chart options adjust
 * the age window and the value scale.
 */
export function FanChartCard({
  results,
  displayReal,
  height,
  ghost = null,
  holdScale = false,
}: FanChartCardProps) {
  const t = useTranslations('simulationCompact.chart')
  const year = useTranslations('workspace.year')
  const money = useMoney()

  const percentiles = percentilesOf(results, displayReal)
  const ghostPercentiles = ghost ? percentilesOf(ghost, displayReal) : null

  const { retirementAge } = results.params
  const pensionAge = mainPension(results.params)?.startAge
  const { selection, setSelection } = useYearSelection()
  const range = useFanRange(
    results.ages,
    retirementAge,
    typeof selection === 'number' ? selection : null,
    setSelection
  )
  const { start, end } = range
  const [scaleMode, setScaleMode] = useState<ScaleMode>('full')
  const [tableOpen, setTableOpen] = useState(false)
  const [band, setBand] = useState<AssetBand>('outer')
  const [showSaved, setShowSaved] = useState(false)
  function chooseColumns(key: AssetBand | 'saved') {
    // Checking the saved median in the compact table leaves the chosen
    // percentile range intact for the age reader and the plot.
    setShowSaved(key === 'saved')
    if (key !== 'saved') setBand(key)
  }

  const visibleAges = useMemo(() => results.ages.slice(start, end + 1), [results.ages, start, end])
  const visible = useMemo(() => {
    const slice = (series: number[]) => series.slice(start, end + 1)
    return {
      p10: slice(percentiles.p10),
      p20: slice(percentiles.p20),
      p50: slice(percentiles.p50),
      p80: slice(percentiles.p80),
      p90: slice(percentiles.p90),
    }
  }, [percentiles, start, end])

  const firstAge = visibleAges[0] ?? 0
  const lastAge = visibleAges[visibleAges.length - 1] ?? firstAge

  // What the value axis has to cover: the draft's upper band (or its 9-in-10
  // edge on the full scale) and the ghost's, cut to the ages on screen.
  const needed = useMemo(() => {
    const series: number[][] =
      scaleMode === 'focus' ? [visible.p80, visible.p50] : [visible.p90, visible.p50]
    if (ghost && ghostPercentiles) {
      const cut = (values: number[]) => sliceByAge(ghost.ages, values, firstAge, lastAge)
      series.push(cut(ghostPercentiles.p50))
      series.push(cut(scaleMode === 'focus' ? ghostPercentiles.p80 : ghostPercentiles.p90))
    }
    return seriesPeak(series)
  }, [visible, scaleMode, ghost, ghostPercentiles, firstAge, lastAge])
  const peak = useHeldPeak(
    needed,
    holdScale,
    `${start}:${end}:${scaleMode}:${displayReal ? 'real' : 'nominal'}`
  )
  const geometry = useMemo(
    () => buildFanGeometry(visibleAges, [], { minPeak: peak }),
    [visibleAges, peak]
  )

  const inRange = (age: number) => age >= firstAge && age <= lastAge
  // Keep the space occupied by the value labels clear, even if a marker
  // sits in the first few pixels of a phone chart.
  const markerPosition = (age: number) => {
    const before = geometry.ageX(age) > FAN_W * 0.63
    return {
      'data-target-age': age,
      'data-side': before ? 'before' : 'after',
      style: { left: before ? geometry.agePct(age) : `max(68px, ${geometry.agePct(age)})` },
    }
  }
  const savedRetirementAge =
    ghost && ghost.params.retirementAge !== retirementAge ? ghost.params.retirementAge : null

  const changes = useMemo(
    // On the first edit the saved series can still be the entire chart.
    // Wait for the draft result instead of reporting a false zero change.
    () =>
      ghost && ghostPercentiles && ghost !== results
        ? differencesByAge(visibleAges, visible.p50, ghost.ages, ghostPercentiles.p50)
        : null,
    [visibleAges, visible, ghost, ghostPercentiles, results]
  )
  const columns = showSaved && changes ? 'saved' : band

  return (
    <ChartViewport title={t('title')}>
      <div
        className="ws-fan"
        data-testid="fan-chart"
        data-ghost={ghost ? 'true' : undefined}
        data-columns={columns}
      >
        <FanToolbar
          id="result-assets-title"
          displayReal={displayReal}
          ages={results.ages}
          retirementAge={retirementAge}
          range={range}
          tableOpen={tableOpen}
          toggleTable={() => setTableOpen((open) => !open)}
          scaleMode={scaleMode}
          setScaleMode={setScaleMode}
        >
          {tableOpen ? (
            <div className="ws-fan-legend ws-fan-hint">
              <span>{t('tableHint')}</span>
              <div className="ws-fan-columns" role="group" aria-label={t('columns')}>
                {(['outer', 'inner', 'saved'] as const).map((key) =>
                  key === 'saved' && !changes ? null : (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={columns === key}
                      onClick={() => chooseColumns(key)}
                    >
                      {key === 'outer' ? 'P10–P90' : key === 'inner' ? 'P20–P80' : t('saved')}
                    </button>
                  )
                )}
              </div>
            </div>
          ) : (
            <ul className="ws-fan-legend ws-asset-legend" data-testid="fan-legend">
              <li>
                <span className="ws-fan-key" data-key="now" aria-hidden="true" />
                <span className="ws-asset-line">{ghost ? t('now') : t('median')}</span>
                {!ghost && <span className="ws-asset-line-short">{year('median')}</span>}
              </li>
              {ghost && (
                <li data-testid="fan-legend-saved">
                  <span className="ws-fan-key" data-key="saved" aria-hidden="true" />
                  {t('saved')}
                </li>
              )}
              <li className="ws-asset-bands">
                <span className="ws-asset-band-label" aria-hidden="true">
                  {t('bandSelection')}
                </span>
                <div role="group" aria-label={t('bandSelection')}>
                  {(['outer', 'inner'] as const).map((key) => {
                    const count = key === 'inner' ? 6 : 8
                    const label =
                      year('range', { count }) + (key === 'inner' ? ' · P20–P80' : ' · P10–P90')
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={band === key}
                        aria-label={label}
                        title={label}
                        data-testid={'fan-band-' + key}
                        onClick={() => chooseColumns(key)}
                      >
                        <span className="ws-fan-key" data-key={key} aria-hidden="true" />
                        {year('rangeShort', { count })}
                      </button>
                    )
                  })}
                </div>
              </li>
            </ul>
          )}
        </FanToolbar>

        <FanYearReader
          band={band}
          selectedAge={range.picked}
          setSelection={range.setSelection}
          tableOpen={tableOpen}
          changes={changes}
          ages={visibleAges}
          values={visible}
          height={height}
          geometry={geometry}
          retirementAge={retirementAge}
          pensionAge={pensionAge}
        >
          <svg viewBox={`0 0 ${FAN_W} ${FAN_H}`} preserveAspectRatio="none" aria-hidden="true">
            {geometry.gridLines.map((grid) => (
              <line
                key={grid.value}
                x1={0}
                x2={FAN_W}
                y1={grid.y}
                y2={grid.y}
                stroke="var(--gray-200)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={geometry.band(visible.p10, visible.p90)} fill="var(--viz-seq-1)" />
            <path d={geometry.band(visible.p20, visible.p80)} fill="var(--viz-seq-2)" />
            {pensionAge !== undefined && inRange(pensionAge) && pensionAge !== retirementAge && (
              <line
                x1={geometry.ageX(pensionAge)}
                x2={geometry.ageX(pensionAge)}
                y1={0}
                y2={FAN_H}
                stroke="var(--line-strong)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {savedRetirementAge !== null && inRange(savedRetirementAge) && (
              <line
                x1={geometry.ageX(savedRetirementAge)}
                x2={geometry.ageX(savedRetirementAge)}
                y1={0}
                y2={FAN_H}
                stroke="var(--viz-ghost)"
                strokeWidth={1}
                strokeDasharray="3 4"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {inRange(retirementAge) && (
              <line
                x1={geometry.ageX(retirementAge)}
                x2={geometry.ageX(retirementAge)}
                y1={0}
                y2={FAN_H}
                stroke="var(--viz-seq-5)"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {ghost && ghostPercentiles && (
              <g data-testid="fan-ghost">
                {(['p10', 'p90'] as const).map((key) => (
                  <path
                    key={key}
                    d={geometry.lineByAge(ghost.ages, ghostPercentiles[key])}
                    fill="none"
                    stroke="var(--viz-ghost)"
                    strokeWidth={1}
                    strokeDasharray="2 4"
                    opacity={GHOST_OUTLINE_OPACITY}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                <path
                  data-testid="fan-ghost-median"
                  d={geometry.lineByAge(ghost.ages, ghostPercentiles.p50)}
                  fill="none"
                  stroke="var(--viz-ghost)"
                  strokeWidth={2}
                  strokeDasharray="7 5"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            )}
            <path
              d={geometry.line(visible.p50)}
              fill="none"
              stroke="var(--viz-seq-5)"
              strokeWidth={2.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {geometry.gridLines.map((grid) => (
            <span
              key={grid.value}
              className="ws-chart-ylabel"
              data-top={grid.y < 26 ? 'true' : undefined}
              style={{ top: grid.topPct }}
            >
              {money.axis(grid.value)}
            </span>
          ))}
          {/* Markers on the age axis, named at the top of the plot. */}
          {inRange(retirementAge) && (
            <span
              className="ws-fan-marker"
              data-marker="retirement"
              {...markerPosition(retirementAge)}
            >
              {t('retirementMarker', { age: retirementAge })}
            </span>
          )}
          {savedRetirementAge !== null && inRange(savedRetirementAge) && (
            <span
              className="ws-fan-marker"
              data-marker="saved"
              {...markerPosition(savedRetirementAge)}
            >
              {t('savedMarker', { age: savedRetirementAge })}
            </span>
          )}
          {pensionAge !== undefined && inRange(pensionAge) && (
            <span className="ws-fan-marker" data-marker="pension" {...markerPosition(pensionAge)}>
              {t('pensionMarker', { age: pensionAge })}
            </span>
          )}
        </FanYearReader>
      </div>
    </ChartViewport>
  )
}
