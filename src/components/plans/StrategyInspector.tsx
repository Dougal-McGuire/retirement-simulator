import { useRef, useState } from 'react'
import { ArrowRight, ChevronDown, CopyPlus } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { WITHDRAWAL_STRATEGIES, type SimulationParams, type WithdrawalStrategy } from '@/types'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import { coverageAtAge, type ComparisonResult } from '@/lib/simulation/strategyComparison'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ScenarioPlanDialog } from './ScenarioPlanDialog'
import { useScenarioPlan } from './useScenarioPlan'
import type { StrategyOutcomes } from './useStrategyComparison'
import type { RuleDetail } from './StrategyFigures'
import { StrategySpending } from './StrategySpending'
import './strategy-inspector.css'

export interface InspectedRule {
  detail: RuleDetail
  rule: WithdrawalStrategy
  trigger: HTMLButtonElement
  restoreFocus: () => void
}

interface Props {
  request: InspectedRule
  currentAge: number
  reference: ComparisonResult
  outcomes: StrategyOutcomes
  active: WithdrawalStrategy
  target: number | null
  runs: number
  age: number | null
  selectAge: (age: number | null) => void
  apply: (rule: WithdrawalStrategy) => void
  close: () => void
}

function Rates({
  base,
  preview,
  runs,
  label,
  metric,
}: {
  base: number
  preview: number
  runs: number
  label: string
  metric: 'rate' | 'held' | 'year'
}) {
  const t = useTranslations('withdrawalPlanner.compare')
  const locale = useLocale()
  const rateChange = useTranslations('simulationCompact.compare.rateChange')
  const format = useFormatter()
  const figure = (value: number, key: 'base' | 'preview') => {
    const held = Math.round((value * runs) / 100)
    return (
      <td role="cell">
        <strong data-testid={`strategy-${key}-${metric}`}>
          {formatSimulationRate(value, locale)}
        </strong>
        <small>
          <span className="rule-path-count">
            {t('count', { held: format.number(held), paths: format.number(runs) })}
          </span>
          <span className="rule-path-ratio" aria-hidden="true">
            {held}/{runs}
          </span>
        </small>
      </td>
    )
  }
  return (
    <tr role="row" data-measure={metric}>
      <th scope="row" role="rowheader">
        {label}
      </th>
      {figure(base, 'base')}
      {figure(preview, 'preview')}
      <td role="cell" data-sign={Math.sign(preview - base)}>
        {formatSimulationRateDelta(preview - base, locale, rateChange)}
      </td>
    </tr>
  )
}

export function StrategyInspector({
  currentAge,
  request,
  reference,
  outcomes,
  active,
  target,
  runs,
  age,
  selectAge,
  apply,
  close,
}: Props) {
  const t = useTranslations('withdrawalPlanner.compare.inspect')
  const labels = useTranslations('parameterControls.fields.withdrawalStrategy.options')
  const compare = useTranslations('withdrawalPlanner.compare')
  const money = useMoney()
  const { activePlan, sourceName, atPlanLimit, limitMessage, saveScenario } = useScenarioPlan()
  const [chosen, setChosen] = useState(request.rule)
  const [proposal, setProposal] = useState<SimulationParams>()
  const returnTo = useRef<HTMLElement | null>(null)
  const alternative = outcomes[chosen]
  const last = [...reference.years.keys()].at(-1)
  if (!alternative || last === undefined || !alternative.years.size) return null
  const label = labels(`${chosen}.label`)
  const baseBudget = reference.budget
  const otherBudget = alternative.budget
  // Keep the requested metric in the first screenful even in landscape.
  const monthlyFirst = request.detail === 'monthly'
  const baseYear = coverageAtAge(reference, age, target)
  const otherYear = coverageAtAge(alternative, age, target)
  const hasYear = baseYear && otherYear && baseYear.paths === otherYear.paths && age !== null
  const yearly =
    hasYear ||
    (age === null &&
      target !== null &&
      baseBudget?.target === target &&
      otherBudget?.target === target &&
      Boolean(baseBudget.byAge && otherBudget.byAge))
  const spending = (
    <StrategySpending
      currentAge={currentAge}
      reference={reference}
      alternative={alternative}
      age={age}
      selectAge={selectAge}
    />
  )
  function save(name: string): string | undefined {
    if (!proposal) return undefined
    const error = saveScenario(name, proposal, request.trigger)
    if (error) return error
    returnTo.current = request.trigger
    close()
    return undefined
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        data-testid="strategy-inspector"
        className="rule-inspector bg-card"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          request.restoreFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('against', { rule: labels(`${active}.label`) })}</DialogDescription>
          <label className="rule-choice">
            <span aria-hidden="true">{label}</span>
            <select
              aria-label={t('candidate')}
              data-testid="strategy-alternative"
              value={chosen}
              onChange={(event) => setChosen(event.target.value as WithdrawalStrategy)}
            >
              {WITHDRAWAL_STRATEGIES.filter((rule) => rule !== active && outcomes[rule]).map(
                (rule) => (
                  <option value={rule} key={rule}>
                    {labels(`${rule}.label`)}
                  </option>
                )
              )}
            </select>
            <ChevronDown size={18} aria-hidden="true" />
          </label>
        </DialogHeader>
        <div className="rule-content" role="region" aria-label={t('outcomes')} tabIndex={0}>
          {monthlyFirst && spending}
          <p className="rule-explainer">{t(`rules.${chosen}`)}</p>
          <table className="rule-rates" data-yearly={yearly || undefined} role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  {yearly ? t('metric') : t('until', { age: last })}
                </th>
                <th scope="col" role="columnheader">
                  {t('base')}
                </th>
                <th scope="col" role="columnheader">
                  {t('candidate')}
                </th>
                <th scope="col" role="columnheader">
                  {t('change')}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <Rates
                base={reference.summary.successRate}
                preview={alternative.summary.successRate}
                runs={runs}
                metric="rate"
                label={yearly ? t('successTo', { age: last }) : t('success')}
              />
              {target !== null &&
                baseBudget?.target === target &&
                otherBudget?.target === target && (
                  <Rates
                    base={baseBudget.rate}
                    preview={otherBudget.rate}
                    runs={runs}
                    metric="held"
                    label={t(yearly ? 'heldEvery' : 'held')}
                  />
                )}
              {hasYear && (
                <Rates
                  base={baseYear.rate}
                  preview={otherYear.rate}
                  runs={baseYear.paths}
                  metric="year"
                  label={t('heldAt', { age })}
                />
              )}
              {yearly && !hasYear && (
                <tr role="row" data-measure="choose">
                  <th scope="row" role="rowheader">
                    {t('heldByAge')}
                  </th>
                  <td role="cell" colSpan={3}>
                    {t('inspectAge')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {target !== null && (
            <p className="rule-explainer" data-testid="strategy-trial-budget">
              {t('trial', { amount: money.full(target, { cents: 'auto' }) })}
            </p>
          )}
          {!monthlyFirst && spending}
          {atPlanLimit && <p className="rule-explainer">{limitMessage}</p>}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={atPlanLimit}
            data-testid="strategy-save-variant"
            onClick={(event) => {
              returnTo.current = event.currentTarget
              // The table caps its run count and can test a different monthly
              // target. Copy the full working plan and only change its rule.
              setProposal({ ...useSimulationStore.getState().params, withdrawalStrategy: chosen })
            }}
          >
            <CopyPlus aria-hidden="true" size={16} />
            {t('variant')}
          </Button>
          <Button
            type="button"
            data-testid="strategy-apply-selection"
            onClick={() => {
              close()
              apply(chosen)
            }}
          >
            {compare('apply')}
            <ArrowRight size={16} aria-hidden="true" />
          </Button>
        </DialogFooter>
        <ScenarioPlanDialog
          open={Boolean(proposal)}
          onOpenChange={(open) => {
            if (!open) setProposal(undefined)
          }}
          sourceName={sourceName}
          suggestedName={label}
          saved={activePlan?.params}
          proposal={proposal}
          onConfirm={save}
          returnFocusRef={returnTo}
          blockedReason={atPlanLimit ? limitMessage : undefined}
        />
      </DialogContent>
    </Dialog>
  )
}
