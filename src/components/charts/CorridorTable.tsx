import { useRef, useLayoutEffect } from 'react'
import { revealWorkspaceRegion } from '@/components/workspace/workspaceNav'
import { useTranslations } from 'next-intl'
import type { SpendingCorridorPoint } from '@/lib/simulation/spendingCorridor'
import { YearTable } from '@/components/simulation-compact/FanYearTable'
import type { YearCursor } from '@/components/workspace/useYearCursor'
import type { CorridorColumn } from './CorridorReadings'

const groups = {
  spending: ['low', 'median', 'high'],
  limits: ['median', 'floor', 'ceiling'],
  funding: ['income', 'portfolio', 'rate'],
}
export type CorridorGroup = keyof typeof groups

/** A narrow table shows three values and the pinned age. On rotation
 * the complete table reappears without replacing the selected row. */
export function CorridorTable({
  columns,
  points,
  reader,
  picked,
  setPicked,
}: {
  columns: CorridorColumn[]
  points: SpendingCorridorPoint[]
  reader: YearCursor
  picked: CorridorGroup
  setPicked: (group: CorridorGroup) => void
}) {
  const t = useTranslations('withdrawalPlanner.corridor')
  const chart = useTranslations('simulationCompact.chart')
  const view = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // This view mounts on the user's table request. Leave the selected
    // row visible even if both bars take up most of a landscape phone.
    if (view.current) revealWorkspaceRegion(view.current)
  }, [])
  const available = (Object.keys(groups) as CorridorGroup[]).filter(
    (group) =>
      group === 'spending' ||
      columns.some((col) => col.key !== 'median' && groups[group].includes(col.key))
  )
  const selected = available.includes(picked) ? picked : 'spending'
  const extra = (key: CorridorColumn['key']) => (groups[selected].includes(key) ? undefined : true)
  return (
    <div className="ws-corridor-annual" ref={view}>
      {available.length > 1 && (
        <div
          className="ws-corridor-columns ws-segmented"
          role="group"
          aria-label={chart('columns')}
        >
          {available.map((group) => (
            <button
              type="button"
              key={group}
              aria-pressed={group === selected}
              onClick={() => setPicked(group)}
            >
              {t(`reader.${group}`)}
            </button>
          ))}
        </div>
      )}
      <YearTable
        testId="corridor-table"
        caption={t('title')}
        ages={reader.ages}
        active={reader.index}
        onSelect={reader.setSelection}
        headers={columns.map(({ key, short, label }) => (
          <th
            key={key}
            scope="col"
            className="ds-num"
            data-extra={extra(key)}
            title={label}
            aria-label={label}
          >
            {short}
          </th>
        ))}
      >
        {(_, index) =>
          columns.map(({ key, value }) => (
            <td
              key={key}
              data-extra={extra(key)}
              className={key === 'median' ? 'ds-num ws-chart-table-strong' : 'ds-num'}
            >
              {value(points[index])}
            </td>
          ))
        }
      </YearTable>
    </div>
  )
}
