'use client'

import { useId, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChartColumn,
  ChartLine,
  Check,
  ChevronDown,
  Target,
} from 'lucide-react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { ageOption } from '@/components/workspace/YearStepper'
import { revealWorkspaceRegion } from '@/components/workspace/workspaceNav'
import { useNearViewport } from '@/components/workspace/useNearViewport'
import { usePlanUndo } from '@/components/workspace/PlanUndo'
import {
  initialStrategyView,
  useWorkspaceUiStore,
  type StrategyView,
} from '@/components/workspace/useWorkspaceUiStore'
import { useMoney } from '@/lib/hooks/useMoney'
import { effectiveRunCount, simulationFingerprint } from '@/lib/simulation/context'
import { baselineMonthlySpending, corridorReferenceAge } from '@/lib/simulation/spendingCorridor'
import { BUDGET_TOLERANCE } from '@/lib/simulation/shortfalls'
import {
  orderedStrategies,
  type StrategyOrder,
  type StrategyMetric,
} from '@/lib/simulation/strategyOrder'
import { StrategyHeaders } from './StrategyHeaders'
import { comparisonBudget, spendingAt } from '@/lib/simulation/strategyComparison'
import { useSimulationStore, useUpdateParams } from '@/lib/stores/simulationStore'
import { WITHDRAWAL_STRATEGIES, type SimulationParams, type WithdrawalStrategy } from '@/types'
import {
  budgetColumns,
  overviewColumns,
  spendingColumns,
  StrategyFigures,
  type RuleDetail,
} from './StrategyFigures'
import { BudgetLevels } from './BudgetLevels'
import { StrategyAge, StrategyBudget } from './StrategyControls'
import { StrategyAxis, StrategySeries, useStrategyHistory } from './StrategyHistory'
import { BudgetActions } from './BudgetActions'
import { StrategyBreakdown } from './StrategyBreakdown'
import { StrategyInspector, type InspectedRule } from './StrategyInspector'
import { useStrategyComparison } from './useStrategyComparison'
import './strategy-comparison.css'
import './strategy-history.css'

export type StrategyComparisonProps = { params: SimulationParams; visible: boolean }

export function StrategyComparison(props: StrategyComparisonProps) {
  const planId = useSimulationStore((state) => state.activePlanId)
  return <CompareRules key={planId} planId={planId} {...props} />
}

// An annual amount can split into fractions of a cent per month.
// Only explain the rounding when it can affect the count for a budget.
function YearlyTarget({ target, params }: { target: number; params: SimulationParams }) {
  const money = useMoney()
  const t = useTranslations('withdrawalPlanner.compare')
  const starting = useMemo(() => baselineMonthlySpending(params), [params])
  const difference = target - starting
  const magnitude = Math.abs(difference)
  const near = starting > 0 && magnitude > BUDGET_TOLERANCE && magnitude < 0.01 - BUDGET_TOLERANCE
  return (
    <>
      {' · '}
      <span data-testid="strategy-yearly-target">
        {t('yearlyTarget', { amount: money.full(target * 12, { cents: 'auto' }) })}
      </span>
      {near && (
        <span className="ws-budget-rounding" data-testid="strategy-rounding">
          {t(difference > 0 ? 'aboveStart' : 'belowStart', {
            change: money.withCents(magnitude * 12),
            start: money.full(starting * 12, { cents: 'auto' }),
          })}
        </span>
      )}
    </>
  )
}

function CompareRules({ planId, params, visible }: StrategyComparisonProps & { planId: string }) {
  const t = useTranslations('withdrawalPlanner.compare')
  const money = useMoney()
  const view = useWorkspaceUiStore(({ strategyView }) =>
    strategyView?.planId === planId ? strategyView : initialStrategyView
  )
  const { budgetView, historyView, custom, expanded, draft } = view
  const year = useWorkspaceUiStore(({ inspection }) =>
    inspection?.planId === planId && !inspection.strategyAverage ? inspection.year : null
  )
  const updateView = (change: Partial<StrategyView>) => {
    // Submitting a new test also clears the entry. Merge against the latest
    // controls so clearing it cannot bring back the previous amount.
    useWorkspaceUiStore.setState(({ strategyView }) => ({
      strategyView: {
        ...(strategyView?.planId === planId ? strategyView : initialStrategyView),
        planId,
        ...change,
      },
    }))
  }
  const start = Math.max(params.currentAge, params.retirementAge)
  const showHistory = historyView && !budgetView && start < params.endAge
  // The comparison has no rows for working years. The retirement
  // average and the first trend year are views, never year selections.
  const age =
    typeof year === 'number' && year >= start && year <= params.endAge
      ? year
      : showHistory
        ? start
        : null
  const selectAge = (value: number | null) => {
    if (!planId) return
    if (value !== null) {
      useWorkspaceUiStore.setState({ inspection: { planId, year: value } })
      return
    }
    useWorkspaceUiStore.setState(({ inspection }) => ({
      inspection:
        inspection?.planId === planId
          ? { ...inspection, strategyAverage: true as const }
          : inspection,
      strategyView: { ...view, planId, historyView: false },
    }))
  }
  // One threshold for the overview, detail dialog and budget test. Keep its
  // full precision even when the displayed monthly amount rounds up a cent.
  const target = custom ?? comparisonBudget(params)
  // A new entry belongs to the field until submitted. Keep the last test
  // on screen and labelled, but never offer to apply it over a pending edit.
  const locale = useLocale()
  const hint = useId()
  const toolbar = useRef<HTMLDivElement>(null)
  const tested = useRef<HTMLDivElement>(null)
  const editBudget = () => {
    updateView({ budgetView: true })
    // Wait for the input to replace the age picker and the dialog's scroll
    // lock to lift. A half-entered replacement still belongs to the field.
    requestAnimationFrame(() => {
      const input = toolbar.current?.querySelector('input')
      if (!input?.getClientRects().length || input.closest('[inert]')) return
      input.focus({ preventScroll: true })
      revealWorkspaceRegion(input, tested.current ?? input)
    })
  }
  const targetLabel = money.full(target, { cents: 'auto' })
  const source =
    custom !== null ? 'local' : params.lifestyleFloorMonthlyReal > 0 ? 'fromMinimum' : 'fromPlan'
  const base = useMemo(
    () => ({ ...params, simulationRuns: Math.min(params.simulationRuns, 1200) }),
    [params]
  )
  // Every row overrides the strategy. A minimum tracks gaps only, so the
  // hook can reuse a matching target when applying the test to the plan.
  const key = useMemo(
    () =>
      simulationFingerprint({
        ...base,
        withdrawalStrategy: WITHDRAWAL_STRATEGIES[0],
        lifestyleFloorMonthlyReal: 0,
      }),
    [base]
  )

  return (
    <div className="ws-strategies">
      <div ref={toolbar} className="ws-strategy-toolbar">
        {!budgetView ? (
          <StrategyAge
            currentAge={params.currentAge}
            start={start}
            end={params.endAge}
            age={age}
            onChange={selectAge}
          />
        ) : (
          <StrategyBudget
            target={target}
            targetLabel={targetLabel}
            hint={hint}
            draft={draft}
            onDraft={(draft) => updateView({ draft })}
            custom={custom !== null}
            onChange={(custom) => updateView({ custom })}
          />
        )}
        {!budgetView && start < params.endAge && (
          <button
            className="ws-strategy-history"
            type="button"
            aria-pressed={showHistory}
            aria-controls="strategy-values"
            data-testid="strategy-compare-history"
            onClick={() => updateView({ historyView: !historyView })}
          >
            <ChartLine size={16} aria-hidden="true" />
            {t('history')}
          </button>
        )}
        <button
          className="ws-strategy-switch"
          type="button"
          data-testid="strategy-compare-budget"
          aria-label={t(budgetView ? 'back' : 'compareBudget')}
          onClick={() => updateView({ budgetView: !budgetView })}
        >
          {budgetView ? (
            <ArrowLeft size={16} aria-hidden="true" />
          ) : (
            <Target size={16} aria-hidden="true" />
          )}
          {budgetView ? (
            t('back')
          ) : (
            <>
              <span className="ws-strategy-test-long">{t('compareBudget')}</span>
              <span className="ws-strategy-test-short">{t('budgetShort')}</span>
            </>
          )}
        </button>
      </div>
      {budgetView && (
        <div ref={tested} className="ws-strategy-tested" id={hint}>
          {draft?.invalid && (
            <p role="alert">{t(draft.locale === locale ? 'invalid' : 'invalidLanguage')}</p>
          )}
          <p role="status">
            {target <= 0 ? (
              t('empty')
            ) : draft ? (
              t('untested', { target: targetLabel })
            ) : (
              <>
                {t('tested', { target: targetLabel })}
                {' · '}
                {t(source)}
                <YearlyTarget target={target} params={params} />
              </>
            )}
          </p>
        </div>
      )}
      {(!budgetView || target > 0) && (
        <ComparisonTable
          key={key}
          params={base}
          visible={visible}
          selectedAge={age}
          showHistory={showHistory}
          selectAge={selectAge}
          target={target > 0 ? target : null}
          source={source}
          budgetView={budgetView}
          editing={draft !== null}
          editBudget={editBudget}
          testBudget={(amount) => {
            if (draft !== null || !toolbar.current) return
            updateView({ custom: amount })
            const button = toolbar.current.querySelector<HTMLButtonElement>('button[type="submit"]')
            if (!button || button.closest('[inert]')) return
            const current = document.activeElement
            if (current && current !== document.body && !current.matches('.ws-find-budget')) return
            button.focus({ preventScroll: true })
            revealWorkspaceRegion(button, tested.current ?? button)
          }}
          requestedOrder={view.order}
          onOrder={(order) => {
            // When the small table puts this metric under each rule,
            // choosing it from the picker should reveal those figures.
            const showMore = order && !['success', 'held', 'monthly'].includes(order.by)
            updateView({ order, expanded: expanded || Boolean(showMore) })
          }}
          expanded={expanded}
          onExpand={() => updateView({ expanded: !expanded })}
          onAdopt={
            draft === null && custom !== null && custom !== params.lifestyleFloorMonthlyReal
              ? () => updateView({ custom: null })
              : undefined
          }
        />
      )}
    </div>
  )
}

interface TableProps extends StrategyComparisonProps {
  selectedAge: number | null
  showHistory: boolean
  selectAge: (age: number | null) => void
  target: number | null
  source: 'local' | 'fromMinimum' | 'fromPlan'
  budgetView: boolean
  editing: boolean
  editBudget: () => void
  testBudget: (amount: number) => void
  requestedOrder: StrategyOrder | null
  onOrder: (next: StrategyOrder | null) => void
  expanded: boolean
  onExpand: () => void
  onAdopt?: () => void
}

// The scope can wrap when the editor opens, or when the budget tools
// replace the age picker. Only the status line stays pinned in landscape.
function watchScope(scope: HTMLDivElement) {
  const box = scope.parentElement
  const status = scope.querySelector('p')
  const head = box?.querySelector('thead')
  if (!box || !status || !head || typeof ResizeObserver === 'undefined') return
  const measure = () => {
    const height = scope.getBoundingClientRect().height || status.getBoundingClientRect().height
    box.style.setProperty('--scope-height', `${height}px`)
    box.style.setProperty('--strategy-head-height', `${head.getBoundingClientRect().height}px`)
  }
  const resize = new ResizeObserver(measure)
  resize.observe(scope)
  resize.observe(status)
  resize.observe(head)
  measure()
  return () => resize.disconnect()
}

function revealRule(button: HTMLElement) {
  const table = button.closest('table')
  if (!table?.tHead) return
  const scope = parseFloat(getComputedStyle(table).getPropertyValue('--scope-height')) || 0
  revealWorkspaceRegion(button, button, table.tHead.offsetHeight + scope)
}

function ComparisonTable({
  params,
  visible,
  selectedAge,
  showHistory,
  selectAge,
  target,
  source,
  budgetView,
  editing,
  editBudget,
  testBudget,
  requestedOrder,
  onOrder,
  expanded,
  onExpand,
  onAdopt,
}: TableProps) {
  const t = useTranslations('withdrawalPlanner.compare')
  const runWithUndo = usePlanUndo()
  const steps = useTranslations('withdrawalPlanner.steps')
  const labels = useTranslations('parameterControls.fields.withdrawalStrategy.options')
  const format = useFormatter()
  const money = useMoney()
  const updateParams = useUpdateParams()
  const ref = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLParagraphElement>(null)
  const [inspecting, inspect] = useState<InspectedRule | null>(null)
  const openDetails =
    (rule: WithdrawalStrategy) => (trigger: HTMLButtonElement, detail: RuleDetail) => {
      const fallback = trigger.closest('tr')?.querySelector<HTMLButtonElement>('th button')
      inspect({
        rule,
        detail,
        trigger,
        restoreFocus() {
          // A different age can reorder the rows. Applying the rule can
          // remove this button, leaving the row heading as the return point.
          const button = trigger.getClientRects().length ? trigger : fallback
          if (!button || button.closest('[inert]')) return
          // Dialog focus restoration is deferred. A quick reader can
          // already be entering another target when this callback runs.
          const current = document.activeElement
          if (current && current !== document.body && current !== button) return
          button.focus({ preventScroll: true })
          revealRule(button)
        },
      })
    }
  const near = useNearViewport(ref, '200px 0px', { once: false })

  const { outcomes, pending, failed, waiting, retry } = useStrategyComparison(
    params,
    visible && near,
    target
  )
  const active = params.withdrawalStrategy
  const rows = Object.values(outcomes)
  const total = WITHDRAWAL_STRATEGIES.length
  const ready = pending.length === 0
  const history = useStrategyHistory(
    showHistory && ready ? outcomes : null,
    active,
    selectedAge,
    selectAge
  )
  const displayedAge = history?.age ?? selectedAge
  const reference = outcomes[active] && spendingAt(outcomes[active], displayedAge)
  const age = displayedAge ?? corridorReferenceAge(params)
  // The chosen age drives monthly spending. The plan's success
  // condition and the sum over retirement keep their original periods.
  const heading = (column: StrategyMetric, short = false) => {
    if (!budgetView && (showHistory || displayedAge !== null)) {
      if (column === 'success') return t('inspect.successTo', { age: params.endAge })
      if (column === 'monthly') return t('historyMonthly', { age })
      if (column === 'lifetimeSpending')
        return t('retirementTotal', {
          start: Math.max(params.currentAge, params.retirementAge),
          end: params.endAge,
        })
    }
    return short && column === 'success'
      ? t('order.short.success')
      : t(`columns.${column}`, { age })
  }
  const best = ready ? Math.max(...rows.map((row) => row.summary.successRate)) : null
  const bestBudget =
    ready && target !== null ? Math.max(...rows.map((row) => row.budget?.rate ?? 0)) : null
  const scale = Math.max(1, ...rows.map((row) => spendingAt(row, displayedAge).typicalRangeP90))
  const runs = format.number(effectiveRunCount(params))
  const overview = !budgetView && !showHistory && selectedAge === null && target !== null
  const columns = showHistory
    ? (['success', 'monthly'] as const)
    : budgetView
      ? budgetColumns
      : overview
        ? overviewColumns
        : spendingColumns
  // A trend plot must stay under the pointer while scrubbing. Resume
  // the chosen order on returning to a table with that column.
  const order =
    !showHistory && columns.some((column) => column === requestedOrder?.by) ? requestedOrder : null
  const rules = orderedStrategies(outcomes, order, displayedAge, target)
  const apply = (rule: WithdrawalStrategy) => {
    if (rule === active || !ready) return
    runWithUndo(
      {
        testId: 'strategy-apply-toast',
        undoTestId: 'strategy-apply-undo',
        message: t('applied', { rule: labels(`${rule}.label`) }),
      },
      () => updateParams({ withdrawalStrategy: rule })
    )
  }
  const adopt = (amount: number) => {
    runWithUndo(
      {
        testId: 'strategy-minimum-toast',
        undoTestId: 'strategy-minimum-undo',
        message: t('adopted', { amount: money.full(amount, { cents: 'auto' }) }),
      },
      () => updateParams({ lifestyleFloorMonthlyReal: amount })
    )
    onAdopt?.()
    legend.current?.focus({ preventScroll: true })
  }

  const period =
    !showHistory && !budgetView && selectedAge !== null
      ? ageOption(t('atAge', { age: selectedAge }), selectedAge, params.currentAge)
      : null
  const tested =
    (budgetView || overview) && target !== null
      ? t('perMonth', { amount: money.full(target, { cents: 'auto' }) })
      : null
  return (
    <div ref={ref}>
      <div className="ws-strategy-tables">
        <div
          ref={watchScope}
          className="ws-strategies-context"
          data-history={showHistory || undefined}
        >
          <p role="status" id="strategy-scope" data-testid="strategy-scope">
            {failed ? (
              t('error')
            ) : ready ? (
              <>
                {period && <strong>{period} ·</strong>}
                {tested && (
                  <strong data-overview={overview || undefined} aria-hidden={overview || undefined}>
                    {tested} ·
                  </strong>
                )}
                {(period || tested) && ' '}
                {!overview && (
                  <span className="ws-strategy-full">
                    {t('paths', { runs })}
                    <span className="sr-only"> · {t('basis')}</span>
                  </span>
                )}
                <span className={overview ? undefined : 'ws-strategy-brief'}>
                  {t('shortPaths', { runs })}
                </span>
                {overview && <span className="ws-strategy-full"> · {t('relative')}</span>}
              </>
            ) : waiting ? (
              t('waiting')
            ) : (
              t('progress', { done: total - pending.length, total })
            )}
          </p>
          {failed && (
            <button className="ws-text-link" type="button" onClick={retry}>
              {t('rerun')}
            </button>
          )}
          {showHistory ? (
            <div className="ws-strategy-history-key">
              <span>{t('historyMedian')}</span>
              <span>{t('historyBand')}</span>
              <span>{t('historyReference')}</span>
            </div>
          ) : (
            <>
              {overview ? (
                <span
                  className="ws-strategy-overview"
                  id="strategy-overview-target"
                  data-testid="strategy-overview-target"
                >
                  {t(source)} ·{' '}
                  <strong>
                    {t('tested', {
                      target: money.full(target, { cents: 'auto' }),
                    })}
                  </strong>
                </span>
              ) : (
                <span className="ws-strategy-full">{t('basis')}</span>
              )}
              {budgetView && target !== null && (
                <BudgetLevels
                  active={active}
                  rules={rules}
                  outcomes={outcomes}
                  target={target}
                  pending={editing}
                  test={testBudget}
                />
              )}
              <button
                className="ws-strategy-more"
                type="button"
                data-testid="strategy-compare-details"
                aria-expanded={expanded}
                aria-controls="strategy-values"
                onClick={onExpand}
              >
                {t(expanded ? 'less' : overview ? 'totals' : 'more')}{' '}
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        <table
          id="strategy-values"
          data-expanded={!showHistory && expanded}
          data-history={showHistory || undefined}
          data-budget={budgetView}
          data-overview={overview || undefined}
          aria-describedby={overview ? 'strategy-overview-target strategy-scope' : 'strategy-scope'}
          onFocusCapture={(event) => {
            if (event.target.matches(':focus-visible') && event.target.closest('tbody'))
              revealRule(event.target)
          }}
          className="ws-strategies-table"
          role="table"
          data-testid="strategy-compare-table"
          aria-busy={!ready && !failed}
          aria-label={steps('compare')}
        >
          <thead role="rowgroup">
            <tr role="row">
              {showHistory ? (
                <>
                  <th scope="col" role="columnheader">
                    {t('columns.strategy')}
                  </th>
                  <th scope="col" role="columnheader" data-column="success">
                    {heading('success')}
                  </th>
                  <th scope="col" role="columnheader" data-column="monthly">
                    {heading('monthly')}
                  </th>
                  <th scope="col" role="columnheader" data-column="history">
                    {history ? <StrategyAxis history={history} /> : t('history')}
                  </th>
                </>
              ) : (
                <StrategyHeaders
                  columns={columns}
                  heading={heading}
                  ready={ready}
                  order={order}
                  onOrder={onOrder}
                />
              )}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {rules.map((rule) => {
              const result = outcomes[rule]
              const row = result && spendingAt(result, displayedAge)
              const budget = result?.budget?.target === target ? result.budget : null
              const selected = rule === active
              const label = labels(`${rule}.label`)
              const action = { rule, label, open: openDetails(rule) }
              return (
                <tr
                  role="row"
                  key={rule}
                  data-testid="strategy-compare-row"
                  data-strategy={rule}
                  data-active={selected || undefined}
                >
                  <th scope="row" role="rowheader">
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-disabled={selected || !ready}
                      onClick={() => apply(rule)}
                      data-testid={`strategy-compare-apply-${rule}`}
                    >
                      {label}
                      <span>
                        {selected ? (
                          <>
                            <Check size={14} aria-hidden="true" />
                            {t('active')}
                          </>
                        ) : (
                          <>
                            {t('apply')}
                            <ArrowRight size={14} aria-hidden="true" />
                          </>
                        )}
                      </span>
                    </button>
                  </th>
                  <StrategyFigures
                    inspect={!selected && ready && reference && row ? action : undefined}
                    breakdown={ready && budget?.breakdown ? action : undefined}
                    columns={columns}
                    heading={heading}
                    row={row}
                    reference={selected ? undefined : reference}
                    budget={budget}
                    best={{ success: best, held: bestBudget }}
                    scale={scale}
                    failed={failed}
                  />
                  {showHistory && (
                    <td role="cell" data-column="history">
                      {history ? (
                        <StrategySeries history={history} rule={rule} active={selected} />
                      ) : failed ? (
                        t('none')
                      ) : (
                        <span className="ws-skeleton" aria-hidden="true" />
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {inspecting?.detail === 'breakdown' && ready && target !== null && (
        <StrategyBreakdown
          initialAge={selectedAge}
          request={inspecting}
          outcomes={outcomes}
          params={params}
          target={target}
          editing={editing}
          editBudget={editBudget}
          close={() => inspect(null)}
        />
      )}
      {inspecting &&
        inspecting.detail !== 'breakdown' &&
        ready &&
        outcomes[active] &&
        inspecting.rule !== active && (
          <StrategyInspector
            currentAge={params.currentAge}
            request={inspecting}
            outcomes={outcomes}
            reference={outcomes[active]}
            active={active}
            target={target}
            age={selectedAge}
            selectAge={selectAge}
            runs={effectiveRunCount(params)}
            apply={apply}
            close={() => inspect(null)}
          />
        )}
      {ready && (
        <p className="ws-strategies-key ws-rule-hint">
          <ChartColumn aria-hidden="true" size={16} />
          {t(budgetView ? 'inspect.hint' : 'inspect.spendingHint')}
          {(overview || budgetView) && ` ${t('breakdown.hint')}`}
        </p>
      )}
      {showHistory ? (
        <p className="ws-strategies-key">{t('historyHint')}</p>
      ) : !budgetView ? (
        <p className="ws-strategies-key">
          <span aria-hidden="true" />
          {selectedAge === null ? t('range') : t('ageRange', { age })}
        </p>
      ) : (
        <p className="ws-strategies-key" tabIndex={-1} ref={legend}>
          {t('budgetKey')}
        </p>
      )}
      {overview && <p className="ws-strategies-key">{t('budgetKey')}</p>}
      {budgetView && !editing && target !== null && ready && (
        <BudgetActions amount={target} adopt={onAdopt ? adopt : undefined} />
      )}
      <details className="ws-withdrawal-disclosure">
        <summary>{t('details')}</summary>
        <p className="ws-withdrawal-muted">
          {showHistory
            ? t('historyNote')
            : budgetView
              ? t('budgetNote')
              : overview
                ? t('overviewNote')
                : t('runsNote', { age })}
        </p>
      </details>
    </div>
  )
}
