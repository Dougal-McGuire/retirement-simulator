import { yearForAge } from '@/lib/simulation/cashFlows'
import type { RefObject } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import { useMoney } from '@/lib/hooks/useMoney'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import type { RetirementAgeComparison } from '@/lib/simulation/retirementFrontier'

interface Props {
  data: RetirementAgeComparison
  params: SimulationParams
  goal: number
  selected?: number
  tableRef: RefObject<HTMLDivElement | null>
  applicable: (age: number) => boolean
  inspectAge: (age: number) => void
  applyAge: (age: number) => void
}

/** The row highlighted for inspection can differ from both the first
 * qualifying age and the age actually applied to the plan. */
export function RetirementAgeTable({
  data,
  params,
  goal,
  selected,
  tableRef,
  applicable,
  applyAge,
  inspectAge,
}: Props) {
  const t = useTranslations('workspace.agePlanner')
  const locale = useLocale()
  const money = useMoney()
  return (
    <div className="ws-age-table" ref={tableRef} tabIndex={0} role="region" aria-label={t('table')}>
      <table>
        <caption className="sr-only">{t('table')}</caption>
        <thead>
          <tr>
            {(['age', 'rate', 'limit'] as const).map((field) => (
              <th scope="col" key={field} aria-label={t(field)}>
                <span className="ws-age-wide">{t(field)}</span>
                <span className="ws-age-compact">{t(`short.${field}`)}</span>
              </th>
            ))}
            <th scope="col" className="ws-age-gain">
              {t('gain')}
            </th>
            <th scope="col" className="ws-age-action-cell">
              <span className="sr-only">{t('action')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr
              key={row.age}
              data-age={row.age}
              data-inspected={row.age === selected || undefined}
              data-testid={row.age === params.retirementAge ? 'age-current' : undefined}
              aria-current={row.age === params.retirementAge || undefined}
              data-earliest={row.age === data.earliestAge || undefined}
            >
              <th scope="row" aria-describedby={`age-date-${row.age}`}>
                <span>{row.age}</span>
                <time aria-hidden="true" id={`age-date-${row.age}`} className="ws-calendar-year">
                  {yearForAge(row.age, params.currentAge)}
                </time>
              </th>
              <td
                title={t('count', {
                  hits: Math.round((row.successRate * data.paths) / 100),
                  paths: data.paths,
                })}
              >
                {data.rows.length === 1 ? (
                  formatSimulationRate(row.successRate, locale, goal)
                ) : (
                  <button
                    type="button"
                    className="ws-age-inspect"
                    data-testid={`age-table-inspect-${row.age}`}
                    aria-label={t('explore.inspectRow', {
                      age: row.age,
                      rate: formatSimulationRate(row.successRate, locale, goal),
                    })}
                    onClick={() => inspectAge(row.age)}
                  >
                    {formatSimulationRate(row.successRate, locale, goal)}
                  </button>
                )}
              </td>
              <td>
                {row.monthlyLimit === null ? t('unfunded') : money.full(row.monthlyLimit)}
                {row.extraYearGain !== null && (
                  <span className="ws-age-gain-inline">
                    {t('gainCompact', { amount: money.signed(row.extraYearGain) })}
                  </span>
                )}
              </td>
              <td className="ws-age-gain">
                {row.extraYearGain === null ? '—' : money.signed(row.extraYearGain)}
              </td>
              <td className="ws-age-action-cell">
                {applicable(row.age) ? (
                  <button
                    type="button"
                    className="ws-link-button ws-age-apply"
                    data-testid={`age-planner-apply-${row.age}`}
                    aria-disabled={row.age === params.retirementAge}
                    aria-label={t(row.age === params.retirementAge ? 'chosen' : 'applyAria', {
                      age: row.age,
                    })}
                    onClick={() => {
                      applyAge(row.age)
                    }}
                  >
                    {row.age === params.retirementAge ? t('current') : t('apply', { age: row.age })}
                  </button>
                ) : (
                  <span
                    title={t('comparisonOnly', {
                      current: params.currentAge,
                      end: params.endAge,
                    })}
                  >
                    —
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
