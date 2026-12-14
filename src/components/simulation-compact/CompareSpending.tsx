'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { CompactPlanName } from '@/components/plans/CompactPlanName'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import { yearForAge } from '@/lib/simulation/cashFlows'
import { calendarAt, ComparisonYear } from './ComparisonYear'
import { commonRetirement, spendingAtAge, type ComparisonSpending } from './comparisonSpending'

interface Props {
  currentAge: number | undefined
  plans: { id: string; name: string; spending: ComparisonSpending }[]
  age: number
  first: number
  last: number
  real: boolean
  onPick: (age: number) => void
}

export function CompareSpending({ currentAge, plans, age, first, last, real, onPick }: Props) {
  const t = useTranslations('simulationCompact.compare.spending')
  const tc = useTranslations('simulationCompact.compare')
  const coverage = useTranslations('workspace.coverage')
  const money = useMoney()
  const locale = useLocale()
  const [explaining, setExplaining] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const guide = useRef<HTMLDivElement>(null)

  // At the bottom of the chart the definitions can open behind the phone
  // actions. Scroll just enough to read them, keeping the trigger in reach.
  useLayoutEffect(() => {
    if (!explaining || !trigger.current || !guide.current) return
    const style = getComputedStyle(trigger.current)
    const room = trigger.current.getBoundingClientRect().top - parseFloat(style.scrollMarginTop)
    const overlap =
      guide.current.getBoundingClientRect().bottom +
      parseFloat(style.scrollMarginBottom) -
      innerHeight
    const distance = Math.min(room, overlap)
    if (distance > 0) window.scrollBy({ top: distance, behavior: 'instant' })
  }, [explaining])

  const shared = commonRetirement(
    plans.map((plan) => plan.spending),
    first,
    last
  )
  const amount = (value: number | null) => (value === null ? '—' : money.full(value))

  return (
    <section
      className="compare-spending"
      aria-labelledby="compare-spending-title"
      data-testid="compare-spending"
      data-age={age}
    >
      <div className="compare-spending-head">
        <h3 id="compare-spending-title" tabIndex={-1}>
          {t('title', { age })}
          {currentAge !== undefined && <ComparisonYear year={yearForAge(age, currentAge)} />}
        </h3>
        {shared && (
          <div className="compare-spending-range">
            <button
              type="button"
              aria-current={age === shared.from ? 'true' : undefined}
              aria-label={t('sharedStart', { age: shared.from })}
              onClick={() => onPick(shared.from)}
              data-testid="compare-shared-start"
            >
              {t('start', { age: shared.from })}
            </button>
            {shared.from !== shared.to && (
              <button
                type="button"
                aria-current={age === shared.to ? 'true' : undefined}
                aria-label={t('sharedEnd', { age: shared.to })}
                onClick={() => onPick(shared.to)}
                data-testid="compare-shared-end"
              >
                {t('end', { age: shared.to })}
              </button>
            )}
          </div>
        )}
      </div>
      <table aria-label={t('table', { age })}>
        <thead>
          <tr>
            <th scope="col">{t('plan')}</th>
            <th scope="col">P10</th>
            <th scope="col">{t('median')}</th>
            <th scope="col" aria-label={t('coveredThrough', { age })}>
              {t('covered')}
            </th>
          </tr>
        </thead>
        <tbody>
          {plans.map(({ id, name, spending }) => {
            const row = spendingAtAge(spending, age)
            const year = currentAge === undefined ? calendarAt(spending.ages, age) : null
            return (
              <tr key={id}>
                <th scope="row" aria-label={year === null ? name : `${name} · ${year}`}>
                  <CompactPlanName name={name} />
                  <ComparisonYear year={year} />
                </th>
                {row.kind === 'retired' ? (
                  <>
                    <td data-testid="compare-spending-low">{amount(row.p10)}</td>
                    <td data-testid="compare-spending-median">
                      <strong>{amount(row.p50)}</strong>
                    </td>
                    <td data-testid="compare-spending-covered">
                      {row.covered === null || row.paths === null || row.rate === null ? (
                        '—'
                      ) : (
                        <>
                          <strong>{formatSimulationRate(row.rate, locale)}</strong>
                          <span>{coverage('count', { count: row.covered, paths: row.paths })}</span>
                        </>
                      )}
                    </td>
                  </>
                ) : (
                  <td colSpan={3}>
                    {row.kind === 'before' ? t('before', { age: row.age }) : tc('outside')}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="compare-spending-foot">
        <span>{t(real ? 'real' : 'nominal')}</span>
        <button
          type="button"
          ref={trigger}
          data-testid="compare-spending-help"
          aria-controls="compare-spending-about"
          aria-expanded={explaining}
          onClick={() => setExplaining((open) => !open)}
          onKeyDown={(event) => {
            if (explaining && event.key === 'Escape') {
              event.stopPropagation()
              setExplaining(false)
            }
          }}
        >
          {t('help')} <ChevronDown size={14} aria-hidden="true" />
        </button>
      </div>
      <div ref={guide} id="compare-spending-about" hidden={!explaining}>
        <p>{t('about')}</p>
        <p>{t('coverage', { age })}</p>
        {shared && shared.from !== shared.to && <p>{t('range')}</p>}
      </div>
    </section>
  )
}
