'use client'

import { memo, useRef } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { buildAssumptionChecks, type AssumptionCheckId } from '@/lib/simulation/assumptionChecks'
import { LongevityNote } from '@/components/forms/fields/LongevityNote'
import { LIFE_TABLE_PERIOD } from '@/lib/longevity/lifeTable'
import { pensionMonthlyAtAge } from '@/lib/simulation/cashFlows'
import { useMoney } from '@/lib/hooks/useMoney'
import { useSimulationParams } from '@/lib/stores/simulationStore'
import type { SimulationParams } from '@/types'
import { useRateFormat } from '../ResultFigures'
import { useNearViewport } from '../useNearViewport'
import { ImpactStatus } from './ImpactStatus'
import {
  assumptionOutcome,
  useAssumptionChecks,
  type AssumptionOutcome,
} from './useAssumptionChecks'

/**
 * "Unsichere Annahmen": what the plan looks like when one of the inputs
 * nobody can know turns out differently. Unlike the levers these are not
 * choices, so nothing here can be applied to the draft.
 */
export const AssumptionList = memo(function AssumptionList() {
  const rootRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const near = useNearViewport(rootRef, '100px 0px', { once: false })
  const { measurement, state, progress, retry } = useAssumptionChecks(near)
  const params = useSimulationParams()
  const t = useTranslations('workspace.assumptions')
  const format = useFormatter()

  const checks = buildAssumptionChecks(params)
  const longer = checks.find(({ id }) => id === 'longerLife')
  const alone = checks.find(({ id }) => id === 'survivor')?.params.survivor
  const measured = state === 'ready' ? measurement : null
  const base = measured ? assumptionOutcome(measured.base) : null
  const byId = new Map(measured?.rows.map((row) => [row.id, row]))

  const percent = (value: number) =>
    format.number(value, { style: 'percent', maximumFractionDigits: 2 })
  const change = (id: AssumptionCheckId, next: SimulationParams) => {
    if (id === 'longerLife') return t('untilAge', { before: params.endAge, after: next.endAge })
    if (id === 'survivor' && next.survivor) {
      const { fromAge, budgetShare, pensionShare } = next.survivor
      const pensions = pensionMonthlyAtAge(params.cashFlows, fromAge, params.legalRetirementAge)
      return t(pensions.total > 0 ? 'survivorPension' : 'survivorBudget', {
        budget: percent(budgetShare),
        pension: percent(pensionShare),
      })
    }
    if (id === 'higherInflation')
      return t('perYear', {
        before: percent(params.averageInflation),
        after: percent(next.averageInflation),
      })
    const equity = { before: percent(params.averageROI), after: percent(next.averageROI) }
    if (!params.glidePathEnabled) return t('perYear', equity)
    return t('perAsset', {
      ...equity,
      bondBefore: percent(params.bondReturn),
      bondAfter: percent(next.bondReturn),
    })
  }

  if (checks.length === 0) return null
  return (
    <section
      ref={rootRef}
      className="ws-levers-group ws-assumptions"
      aria-labelledby="levers-assumptions-title"
      data-testid="assumption-checks"
      data-measure={state}
    >
      <header className="ws-levers-head">
        <h3
          id="levers-assumptions-title"
          className="ws-levers-title"
          ref={headingRef}
          tabIndex={-1}
        >
          {t('title')}
        </h3>
        <ImpactStatus heading={headingRef} state={state} progress={progress} retry={retry} />
      </header>
      <p className="ws-levers-lede">{t('description')}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('assumption')}</th>
            <th scope="col">{t('rate')}</th>
            <th scope="col">
              {t('spending')}
              <span>{t('spendingBasis')}</span>
            </th>
          </tr>
        </thead>
        <tbody aria-busy={!measured}>
          <OutcomeRow name={t('plan')} outcome={base} failed={!!retry} />
          {checks.map(({ id, params: next }) => (
            <OutcomeRow
              key={id}
              id={id}
              name={t(`checks.${id}`, {
                years: next.endAge - params.endAge,
                age: next.survivor?.fromAge ?? 0,
              })}
              detail={change(id, next)}
              outcome={byId.get(id) ?? null}
              failed={!!retry}
            />
          ))}
        </tbody>
      </table>
      {alone && (
        <p className="mt-2 text-sm text-muted-foreground" data-testid="survivor-note">
          {t('survivorNote', { age: alone.fromAge, period: LIFE_TABLE_PERIOD })}
        </p>
      )}
      {longer && <LongevityNote params={params} endAge={longer.params.endAge} className="mt-2" />}
    </section>
  )
})

function OutcomeRow({
  id,
  name,
  detail,
  outcome,
  failed,
}: {
  id?: AssumptionCheckId
  name: string
  detail?: string
  outcome: AssumptionOutcome | null
  failed: boolean
}) {
  const formatRate = useRateFormat()
  const money = useMoney()
  const pending = failed ? (
    <span aria-hidden="true">–</span>
  ) : (
    <span className="ws-skeleton" aria-hidden="true" />
  )
  return (
    <tr data-check={id ?? 'plan'}>
      <th scope="row">
        {name}
        {detail && <span>{detail}</span>}
      </th>
      <td>{outcome ? formatRate(outcome.successRate) : pending}</td>
      <td>{outcome ? (outcome.spending ? money.full(outcome.spending.amount) : '–') : pending}</td>
    </tr>
  )
}
