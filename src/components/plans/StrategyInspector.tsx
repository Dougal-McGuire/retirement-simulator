import { useRef, useState } from 'react'
import { ArrowRight, ChevronDown, CopyPlus } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { WITHDRAWAL_STRATEGIES, type SimulationParams, type WithdrawalStrategy } from '@/types'
import { formatSimulationRate, formatSimulationRateDelta } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import type { ComparisonResult } from '@/lib/simulation/strategyComparison'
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
import { StrategySpending } from './StrategySpending'
import './strategy-inspector.css'

export interface InspectedRule {
  rule: WithdrawalStrategy
  trigger: HTMLButtonElement
  fallback?: HTMLButtonElement | null
}

interface Props {
  request: InspectedRule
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
  until,
  metric,
}: {
  base: number
  preview: number
  runs: number
  label: string
  until: string
  metric: 'rate' | 'held'
}) {
  const t = useTranslations('withdrawalPlanner.compare')
  const locale = useLocale()
  const rateChange = useTranslations('simulationCompact.compare.rateChange')
  const format = useFormatter()
  const figure = (value: number, key: 'base' | 'preview') => (
    <td role="cell">
      <span className="rule-mobile-label" aria-hidden="true">
        {t(key === 'base' ? 'inspect.base' : 'inspect.candidate')}
      </span>
      <strong data-testid={`strategy-${key}-${metric}`}>
        {formatSimulationRate(value, locale)}
      </strong>
      <small>
        {t('count', {
          held: format.number(Math.round((value * runs) / 100)),
          paths: format.number(runs),
        })}
      </small>
    </td>
  )
  return (
    <tr role="row">
      <th scope="row" role="rowheader">
        {label}
        <span className="rule-mobile-label" aria-hidden="true">
          {until}
        </span>
      </th>
      {figure(base, 'base')}
      {figure(preview, 'preview')}
      <td role="cell" data-sign={Math.sign(preview - base)}>
        <span className="rule-mobile-label" aria-hidden="true">
          {t('inspect.change')}
        </span>
        <span>{formatSimulationRateDelta(preview - base, locale, rateChange)}</span>
      </td>
    </tr>
  )
}

export function StrategyInspector({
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
          const previous = request.trigger.isConnected ? request.trigger : request.fallback
          previous?.focus({ preventScroll: true })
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
          <p className="rule-explainer">{t(`rules.${chosen}`)}</p>
          <table className="rule-rates" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  {t('until', { age: last })}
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
                until={t('until', { age: last })}
                label={t('success')}
              />
              {target !== null &&
                baseBudget?.target === target &&
                otherBudget?.target === target && (
                  <Rates
                    base={baseBudget.rate}
                    preview={otherBudget.rate}
                    runs={runs}
                    metric="held"
                    until={t('until', { age: last })}
                    label={t('held')}
                  />
                )}
            </tbody>
          </table>
          {target !== null && (
            <p className="rule-explainer" data-testid="strategy-trial-budget">
              {t('trial', { amount: money.full(target, { cents: !Number.isInteger(target) }) })}
            </p>
          )}
          <StrategySpending
            reference={reference}
            alternative={alternative}
            age={age}
            selectAge={selectAge}
          />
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
