'use client'

import { useRef, useState } from 'react'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { formatSimulationRate } from '@/lib/format/simulationRate'
import { useMoney } from '@/lib/hooks/useMoney'
import { BudgetByAge } from './BudgetByAge'
import { SegmentedRadio } from '@/components/ui/segmented-radio'
import { budgetYears, type BudgetResult } from '@/lib/simulation/strategyComparison'
import { WITHDRAWAL_STRATEGIES, type SimulationParams, type WithdrawalStrategy } from '@/types'
import type { InspectedRule } from './StrategyInspector'
import type { StrategyOutcomes } from './useStrategyComparison'
import './strategy-inspector.css'
import './strategy-breakdown.css'

type Counts = NonNullable<BudgetResult['breakdown']>

interface Props {
  planName?: string
  initialAge: number | null
  request: Pick<InspectedRule, 'restoreFocus' | 'rule'>
  standalone?: boolean
  outcomes: StrategyOutcomes
  target: number
  params: SimulationParams
  editing: boolean
  editBudget?: () => void
  close: () => void
}

function BudgetCounts({ budget, b }: { budget: BudgetResult; b: Counts }) {
  const t = useTranslations('withdrawalPlanner.compare.breakdown')
  const format = useFormatter()
  const rows = [
    ['funded', b.fundedHeld, b.fundedBelow, b.funded],
    ['gaps', b.gapHeld, b.gapBelow, b.gaps],
    ['pathTotal', budget.held, budget.affectedPaths, budget.paths],
  ] as const
  return (
    <table className="budget-counts" data-testid="breakdown-counts">
      <caption className="sr-only">{t('title')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('heading')}</th>
          <th scope="col">{t('held')}</th>
          <th scope="col">{t('below')}</th>
          <th scope="col">{t('total')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([key, held, below, total]) => (
          <tr key={key}>
            <th scope="row">{t(key)}</th>
            <td>{format.number(held)}</td>
            <td data-emphasis={(key === 'funded' && below > 0) || undefined}>
              {format.number(below)}
            </td>
            <td>{format.number(total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The two checks can differ in either direction. A path with a funding
 * gap outside retirement may still meet every retirement budget. */
function BudgetReading({ budget, b }: { budget: BudgetResult; b: Counts }) {
  const t = useTranslations('withdrawalPlanner.compare.breakdown')
  if (b.fundedBelow > 0) return t('bridge', { count: b.fundedBelow })
  if (b.gapHeld > 0) return t('inverse', { count: b.gapHeld })
  if (!b.fundedHeld) return t('none', { paths: budget.paths })
  if (b.fundedHeld === budget.paths) return t('all', { paths: budget.paths })
  return t('identical', { count: b.fundedHeld, paths: budget.paths })
}

function BudgetMisses({ budget }: { budget: BudgetResult }) {
  const t = useTranslations('withdrawalPlanner.compare.breakdown')
  const format = useFormatter()
  const money = useMoney()
  const {
    affectedPaths,
    medianFirstAge: first,
    medianAffectedYears: years,
    medianMonthlyGapReal: gap,
  } = budget
  if (!affectedPaths || gap === null || first === null || years === null) return null
  return (
    <div className="budget-misses" data-testid="breakdown-misses">
      <h3>{t('misses', { count: affectedPaths })}</h3>
      <dl>
        <div>
          <dt>{t('shortfall')}</dt>
          <dd>{money.withCents(gap)}</dd>
        </div>
        <div>
          <dt>{t('first')}</dt>
          <dd>{format.number(first)}</dd>
        </div>
        <div>
          <dt>{t('years')}</dt>
          <dd>{format.number(years)}</dd>
        </div>
      </dl>
      <p className="rule-explainer">
        {t('basis')}
        {gap > 0 && gap < 0.01 && ` ${t('subCent')}`}
      </p>
    </div>
  )
}

export function StrategyBreakdown({
  planName,
  initialAge,
  request,
  standalone = false,
  outcomes,
  params,
  target,
  editing,
  editBudget,
  close,
}: Props) {
  const t = useTranslations('withdrawalPlanner.compare.breakdown')
  const labels = useTranslations('parameterControls.fields.withdrawalStrategy.options')
  const compare = useTranslations('withdrawalPlanner.compare')
  const money = useMoney()
  const locale = useLocale()
  const format = useFormatter()
  const yearly = useTranslations('withdrawalPlanner.compare.breakdown.byAge')
  const report = useTranslations('workspace.budgetResult')
  const [byAge, setByAge] = useState(false)
  const [selected, select] = useState<number | null>(initialAge)
  const [chosen, setChosen] = useState(request.rule)
  const title = useRef<HTMLHeadingElement>(null)
  const follow = useRef(false)
  const matches = (rule: WithdrawalStrategy) => {
    const budget = outcomes[rule]?.budget
    return budget?.target === target && budget.breakdown
  }
  const result = outcomes[chosen]
  const budget = result?.budget
  const b = budget?.breakdown
  if (!result || !budget || !b || budget.target !== target) return null
  const years = budgetYears(result, target)
  // The dialog keeps its own year. Inspecting a rule must leave the
  // reader's table and focus target intact when the dialog closes.
  const age = selected ?? years?.common?.age ?? years?.ages[0]
  const { paths } = budget
  const amount = money.full(target, { cents: 'auto' })
  const { legacyTargetReal, endAge } = params
  const goal = money.full(legacyTargetReal, { cents: 'auto' })
  const rate = (key: 'success' | 'held', value: number, count: number) => (
    <div data-testid={key === 'held' ? 'breakdown-budget' : 'breakdown-success'}>
      <dt>{compare(`columns.${key}`)}</dt>
      <dd>
        <strong>{formatSimulationRate(value, locale)}</strong>
        <span>{compare('count', { held: format.number(count), paths: format.number(paths) })}</span>
      </dd>
    </div>
  )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        data-testid="strategy-breakdown"
        data-report={standalone || undefined}
        className="rule-inspector budget-breakdown bg-card"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          title.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (follow.current && editBudget) {
            editBudget()
            return
          }
          request.restoreFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle tabIndex={-1} ref={title}>
            {t('title')}
          </DialogTitle>
          <DialogDescription aria-live="polite" data-testid="breakdown-status">
            {planName && (
              <strong className="budget-plan-name" data-testid="breakdown-plan">
                {planName} ·{' '}
              </strong>
            )}
            {standalone
              ? report(params.lifestyleFloorMonthlyReal ? 'personal' : 'starting', {
                  rule: labels(`${chosen}.label`),
                })
              : t(chosen === params.withdrawalStrategy ? 'active' : 'preview')}
          </DialogDescription>
          {!standalone && (
            <label className="rule-choice">
              <span aria-hidden="true">{labels(`${chosen}.label`)}</span>
              <select
                aria-label={t('rule')}
                data-testid="breakdown-rule"
                value={chosen}
                onChange={(event) => setChosen(event.target.value as WithdrawalStrategy)}
              >
                {WITHDRAWAL_STRATEGIES.filter(matches).map((rule) => (
                  <option key={rule} value={rule}>
                    {labels(`${rule}.label`)}
                    {rule === params.withdrawalStrategy ? ` · ${compare('active')}` : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={18} aria-hidden="true" />
            </label>
          )}
        </DialogHeader>
        <div className="rule-content" role="region" aria-label={t('title')} tabIndex={0}>
          <div className="budget-years-switch">
            <p data-testid="breakdown-target" className="budget-target">
              {t('target', { amount, age: Math.max(params.retirementAge, params.currentAge) })}
            </p>
            {years && (
              <SegmentedRadio
                testId="breakdown-views"
                ariaLabel={yearly('series')}
                className="ws-gaps-views"
                value={byAge}
                onChange={(value) => {
                  setByAge(value)
                  if (value && age !== undefined) select(age)
                }}
                options={[
                  { value: false, label: yearly('overall') },
                  { value: true, label: yearly('annual') },
                ]}
              />
            )}
          </div>
          {editing && <p data-testid="breakdown-pending">{t('pending')}</p>}
          {byAge && years && age !== undefined ? (
            <BudgetByAge
              currentAge={params.currentAge}
              data={years}
              selected={age}
              choose={select}
            />
          ) : (
            <>
              <dl className="budget-totals" aria-live="polite" aria-atomic="true">
                {rate('success', result.summary.successRate, b.successful)}
                {rate('held', budget.rate, budget.held)}
              </dl>
              <p data-testid="breakdown-explanation" className="budget-explain">
                <BudgetReading budget={budget} b={b} />
              </p>
              <h3>{t('frame', { paths, end: endAge })}</h3>
              <BudgetCounts budget={budget} b={b} />
              {legacyTargetReal > 0 && b.funded > 0 && (
                <p className="budget-legacy" data-testid="breakdown-legacy">
                  {b.bequestOnly
                    ? t('legacy', { count: b.bequestOnly, goal })
                    : t('legacyAll', { goal })}
                </p>
              )}
              <p className="rule-explainer">{t('definition')}</p>
              <BudgetMisses budget={budget} />
            </>
          )}
        </div>
        <DialogFooter>
          <button
            className="workspace-button"
            type="button"
            data-testid="breakdown-close"
            onClick={close}
          >
            {t('close')}
          </button>
          {editBudget && (
            <button
              className="workspace-button workspace-button-primary"
              type="button"
              data-testid="breakdown-change"
              onClick={() => {
                follow.current = true
                close()
              }}
            >
              {standalone ? report('compare') : t('change')}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
