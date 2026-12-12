'use client'

import { useCallback, useMemo, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { WITHDRAWAL_STRATEGIES } from '@/types'
import { mainPension } from '@/lib/insights/ledger'
import { InfoTip } from '@/components/ui/info-tip'
import { Slider } from '@/components/ui/slider'
import { LabeledNumberInput } from '@/components/forms/fields/LabeledNumberInput'
import type { SpendingCorridorChartProps } from '@/components/charts/SpendingCorridorChart'
import { SectionBoundary } from '@/components/errors/SectionBoundary'
import { lazyComponent, preloadOnIntent } from '@/components/lazy/lazyComponent'
import { useChartFormatters } from '@/components/charts/useChartFormatters'
import { AnimatedNumber } from '@/components/workspace/AnimatedNumber'
import { LazyMount } from '@/components/workspace/LazyMount'
import { Skeleton } from '@/components/workspace/Skeleton'
import {
  buildSpendingCorridor,
  corridorReferenceAge,
  summarizeStrategyOutcome,
} from '@/lib/simulation/spendingCorridor'
import { WithdrawalBreakdown } from './WithdrawalBreakdown'
import { useDisplayReal } from '@/lib/stores/displayStore'
import { useSimulationParams, useUpdateParams } from '@/lib/stores/simulationStore'
import type { StrategyComparisonProps } from './StrategyComparison'
import { ViewLoading } from '@/components/workspace/ViewLoading'
import { useUsableResults } from '@/components/workspace/useUsableResults'
import { useWorkspaceUiStore, type WithdrawalTab } from '@/components/workspace/useWorkspaceUiStore'

const StrategyComparison = lazyComponent<StrategyComparisonProps>(
  () => import('./StrategyComparison').then((m) => m.StrategyComparison),
  () => (
    <ViewLoading view="compare">
      <Skeleton height={44} />
      {WITHDRAWAL_STRATEGIES.map((strategy) => (
        <Skeleton key={strategy} height={60} style={{ marginTop: 8 }} />
      ))}
    </ViewLoading>
  )
)
const RetirementAgePlanner = lazyComponent(
  () =>
    import('@/components/workspace/sections/RetirementAgePlanner').then(
      (m) => m.RetirementAgePlanner
    ),
  () => (
    <ViewLoading view="age">
      <Skeleton height={68} />
      <Skeleton height={108} style={{ marginTop: 12 }} />
      <Skeleton variant="chart" height={142} style={{ marginTop: 12 }} />
    </ViewLoading>
  )
)
const tabs: readonly WithdrawalTab[] = ['corridor', 'compare', 'age']
const tabIntent = {
  corridor: undefined,
  compare: preloadOnIntent(StrategyComparison.preload),
  age: preloadOnIntent(RetirementAgePlanner.preload),
}

/**
 * The corridor chart, code-split: it is the only Recharts chart on the page's
 * first screen path (below the fold, inside a `LazyMount`), and statically
 * importing it put all of Recharts into the workspace's first-load JS. The
 * placeholder is the chart's own frame at its final height, so nothing moves
 * when it arrives; a chunk that does not arrive throws to the chart's
 * `SectionBoundary`.
 */
const SpendingCorridorChart = lazyComponent<SpendingCorridorChartProps>(
  () =>
    import('@/components/charts/SpendingCorridorChart').then(
      (module) => module.SpendingCorridorChart
    ),
  CorridorChartSkeleton
)

function CorridorChartSkeleton({ title }: SpendingCorridorChartProps) {
  return (
    <div className="ws-withdrawal-chart">
      {title}
      <Skeleton
        variant="chart"
        height="calc(var(--ws-withdrawal-chart-h) + 64px)"
        className="ws-withdrawal-chart-placeholder"
      />
    </div>
  )
}

interface StatItem {
  key: string
  label: string
  /** The readout; `null` shows `placeholder` ("None", or "—" before a run). */
  value: number | null
  format: (value: number) => string
  placeholder: string
  hint: string
  /** Fine print folded into an ⓘ beside the label. */
  tip?: string
}

/**
 * Entnahme is split along its seam. The cause — which rule, and how it is
 * tuned — is a group of the control column (`WithdrawalRuleGroup`), next to
 * every other input. The effect — the readouts, the spending corridor and the
 * comparison of all five rules over the same market paths — stays on the
 * result canvas (`WithdrawalOutcome`), where it answers live.
 *
 * The corridor is the section's only spending chart. It carries what the old
 * "spending strategy in detail" chart added (the mean withdrawal rate in its
 * tooltip, the reading guide, the legend note); the rule explanation sits
 * under the settings as "How your rule behaves".
 *
 * Every edit goes through `updateParams`, i.e. into the plan's working copy.
 * Nothing here writes to a stored plan.
 */

/** `formatPercent` / `formatRatio` as both halves print them. */
function useWithdrawalFormat() {
  const format = useFormatter()
  const formatPercent = useCallback(
    (value: number, maximumFractionDigits = 1) =>
      format.number(value, { style: 'percent', minimumFractionDigits: 0, maximumFractionDigits }),
    [format]
  )
  const formatRatio = useCallback(
    (value: number) =>
      `${format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`,
    [format]
  )
  return { format, formatPercent, formatRatio }
}

/**
 * Column group `rule` ("Entnahme"): choose the rule and tune it. The outcome
 * is on the canvas, in view beside it.
 */
export function WithdrawalRuleGroup() {
  const t = useTranslations('withdrawalPlanner')
  const tControls = useTranslations('parameterControls')
  const tSpending = useTranslations('spendingChart')
  const tSetup = useTranslations('setup')
  const params = useSimulationParams()
  const updateParams = useUpdateParams()
  const { format, formatPercent } = useWithdrawalFormat()

  const strategy = params.withdrawalStrategy
  const showRateSlider = strategy !== 'fixedReal' && strategy !== 'lifecycleDynamic'
  const showGuardrails = strategy === 'vanguardDynamic'
  const showRealFloor = strategy === 'percentOfPortfolio' || strategy === 'lifecycleDynamic'
  const showSettings = showRateSlider || showRealFloor

  // "How your rule behaves" follows the settings live, not the last run.
  const ruleEffect = tSpending(`explanation.strategies.${strategy}`, {
    withdrawalRate: formatPercent(params.dsWithdrawalRate, 2),
    ceiling: formatPercent(params.dsCeilingRate, 1),
    floor: formatPercent(params.dsFloorRate, 1),
  })

  return (
    <section
      id="plan-editor-withdrawal"
      data-testid="plan-editor-withdrawal"
      className="ws-withdrawal-cause"
    >
      <div className="ws-withdrawal-step">
        <h4 id="withdrawal-choose-title" className="ws-withdrawal-h3">
          {t('steps.choose')}
        </h4>
        <div
          className="ws-withdrawal-options"
          role="group"
          aria-labelledby="withdrawal-choose-title"
          data-testid="withdrawal-strategy-picker"
        >
          {WITHDRAWAL_STRATEGIES.map((option) => (
            <button
              key={option}
              type="button"
              id={`withdrawal-strategy-${option}`}
              className="ws-withdrawal-option"
              aria-pressed={strategy === option}
              data-testid={`withdrawal-strategy-${option}`}
              onClick={() => updateParams({ withdrawalStrategy: option })}
            >
              <span className="ws-withdrawal-option-mark" aria-hidden="true" />
              <span className="ws-withdrawal-option-text">
                <span className="ws-withdrawal-option-label">
                  {tControls(`fields.withdrawalStrategy.options.${option}.label`)}
                </span>
                <span className="ws-withdrawal-option-description">
                  {tControls(`fields.withdrawalStrategy.options.${option}.description`)}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="ws-withdrawal-step">
        <div className="ws-withdrawal-heading">
          <h4 className="ws-withdrawal-h3">{t('steps.tune')}</h4>
          <InfoTip
            label={t('steps.tune')}
            side="bottom"
            content={
              <>
                {showRateSlider && <p>{tControls('fields.dsWithdrawalRate.tooltip')}</p>}
                <p className={showRateSlider ? 'mt-2' : undefined}>{t('tradeoff')}</p>
              </>
            }
          />
        </div>

        {showSettings ? (
          <div className="ws-withdrawal-settings">
            {showRateSlider && (
              <RuleSlider
                id="planner-dsWithdrawalRate"
                label={tControls('fields.dsWithdrawalRate.label')}
                value={params.dsWithdrawalRate * 100}
                onValueChange={(value) => updateParams({ dsWithdrawalRate: value / 100 })}
                min={2}
                max={8}
                step={0.25}
                valueLabel={formatPercent(params.dsWithdrawalRate, 2)}
                minLabel={formatPercent(0.02, 0)}
                maxLabel={formatPercent(0.08, 0)}
              />
            )}
            {showGuardrails && (
              <>
                <RuleSlider
                  id="planner-dsCeilingRate"
                  label={tControls('fields.dsCeilingRate.label')}
                  value={params.dsCeilingRate * 100}
                  onValueChange={(value) => updateParams({ dsCeilingRate: value / 100 })}
                  min={0}
                  max={15}
                  step={0.5}
                  valueLabel={formatPercent(params.dsCeilingRate, 1)}
                  minLabel={formatPercent(0, 0)}
                  maxLabel={formatPercent(0.15, 0)}
                />
                <RuleSlider
                  id="planner-dsFloorRate"
                  label={tControls('fields.dsFloorRate.label')}
                  value={params.dsFloorRate * 100}
                  onValueChange={(value) => updateParams({ dsFloorRate: value / 100 })}
                  min={-15}
                  max={0}
                  step={0.5}
                  valueLabel={formatPercent(params.dsFloorRate, 1)}
                  minLabel={formatPercent(-0.15, 0)}
                  maxLabel={formatPercent(0, 0)}
                />
              </>
            )}
            {showRealFloor && (
              <LabeledNumberInput
                id="planner-spendingFloorReal"
                label={tControls('fields.spendingFloorReal.label')}
                value={params.spendingFloorReal}
                onChange={(value) => updateParams({ spendingFloorReal: value })}
                helpText={tControls('fields.spendingFloorReal.tooltip')}
                className="w-full"
                unit={tSetup('units.currency')}
                groupThousands
                min={0}
                max={500000}
                rangeMessage={tSetup('validation.range', {
                  min: format.number(0),
                  max: format.number(500000),
                })}
                invalidMessage={tSetup('validation.notANumber')}
              />
            )}
          </div>
        ) : (
          <p className="ws-withdrawal-muted">{t('noParams')}</p>
        )}

        <LabeledNumberInput
          id="planner-lifestyleFloorMonthlyReal"
          label={tControls('fields.lifestyleFloorMonthlyReal.label')}
          value={params.lifestyleFloorMonthlyReal ?? 0}
          onChange={(value) => updateParams({ lifestyleFloorMonthlyReal: value })}
          helpText={tControls('fields.lifestyleFloorMonthlyReal.tooltip')}
          unit={tSetup('units.currency')}
          groupThousands
          groupFractionDigits={2}
          min={0}
          rangeMessage={tControls('fields.lifestyleFloorMonthlyReal.range')}
          invalidMessage={tSetup('validation.notANumber')}
        />

        <div className="ws-withdrawal-effect" data-testid="withdrawal-rule-effect">
          <h4>{t('steps.effect')}</h4>
          <p>{ruleEffect}</p>
        </div>
      </div>
    </section>
  )
}

/**
 * Entnahme on the canvas (`#withdrawal`): what the rule does — four readouts,
 * the spending corridor, and the same plan under all five rules.
 */
export function WithdrawalOutcome() {
  const activeTab = useWorkspaceUiStore((state) => state.withdrawalTab)
  // Mount on first selection and keep the calculated rows across tab changes.
  const [comparisonOpened, setComparisonOpened] = useState(activeTab === 'compare')
  const [ageOpened, setAgeOpened] = useState(activeTab === 'age')
  function selectTab(tab: WithdrawalTab) {
    if (tab === 'compare') setComparisonOpened(true)
    if (tab === 'age') setAgeOpened(true)
    useWorkspaceUiStore.setState({ withdrawalTab: tab })
  }
  const t = useTranslations('withdrawalPlanner')
  const tSpending = useTranslations('spendingChart')

  const params = useSimulationParams()
  const results = useUsableResults()
  const displayReal = useDisplayReal()
  const { formatCurrency, formatCurrencyShort } = useChartFormatters()
  const { formatPercent, formatRatio } = useWithdrawalFormat()

  // The corridor always follows the *results'* own parameter set: drawing the
  // floor of the strategy the user just picked over a band produced by the
  // previous one would be a straightforward lie for the ~100ms until the
  // debounced re-run lands.
  const corridor = useMemo(
    () => (results ? buildSpendingCorridor(results.params, results, displayReal) : null),
    [results, displayReal]
  )
  const metrics = useMemo(
    () => (results ? summarizeStrategyOutcome(results.params, results) : null),
    [results]
  )

  const referenceAge = metrics?.referenceAge ?? corridorReferenceAge(params)
  const retirementAge = Math.max(
    results?.params.currentAge ?? params.currentAge,
    results?.params.retirementAge ?? params.retirementAge
  )
  const stats = useMemo<StatItem[]>(() => {
    const none = t('stats.none')
    const pending = t('compare.none')
    const unit = t('stats.unit')
    const monthly = (value: number) => `${formatCurrency(Math.round(value))}${unit}`
    const floor =
      metrics?.guaranteedFloor != null && metrics.guaranteedFloor > 0
        ? Math.round(metrics.guaranteedFloor)
        : null
    return [
      {
        key: 'firstYear',
        label: t('stats.firstYear'),
        value: metrics ? Math.round(metrics.firstYearMonthlySpending) : null,
        format: monthly,
        placeholder: pending,
        hint: t('stats.firstYearHint', { age: retirementAge }),
      },
      {
        key: 'floor',
        label: t('stats.floor'),
        value: floor,
        format: monthly,
        placeholder: metrics ? none : pending,
        hint: t('stats.floorHint', { age: referenceAge }),
        // A floor is paid from the portfolio: say so wherever one is promised.
        tip: floor !== null ? t('corridor.caveat') : undefined,
      },
      {
        key: 'volatility',
        label: t('stats.volatility'),
        value: metrics?.volatilityRatio || null,
        format: formatRatio,
        placeholder: metrics ? none : pending,
        hint: t('stats.volatilityHint', { age: referenceAge }),
      },
      {
        key: 'success',
        label: t('stats.success'),
        value: metrics ? metrics.successRate / 100 : null,
        format: (value) => formatPercent(value, 1),
        placeholder: pending,
        hint: t('stats.successHint'),
      },
    ]
  }, [t, metrics, formatCurrency, formatPercent, formatRatio, retirementAge, referenceAge])

  // Stable, so the memoized chart does not redraw on every planner render.
  const corridorHeading = useMemo(
    () => (
      <div className="ws-withdrawal-heading">
        <h3 id="withdrawal-corridor-title" className="ws-withdrawal-h3">
          {t('corridor.title')}
        </h3>
        <InfoTip
          content={tSpending('explanation.reading')}
          label={tSpending('explanation.readingLabel')}
          side="bottom"
        />
        <span className="ws-withdrawal-chart-unit">
          {t(displayReal ? 'corridor.realMonthly' : 'corridor.nominalMonthly')}
        </span>
      </div>
    ),
    [t, tSpending, displayReal]
  )

  return (
    <div className="ws-withdrawal" data-testid="withdrawal-planner">
      <div
        className="ws-withdrawal-tabs"
        role="tablist"
        aria-label={t('tabs.label')}
        data-testid="withdrawal-tabs"
      >
        {tabs.map((tab, index) => {
          const selected = activeTab === tab
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`withdrawal-tab-${tab}`}
              aria-selected={selected}
              aria-controls={`withdrawal-panel-${tab}`}
              tabIndex={selected ? 0 : -1}
              data-testid={`withdrawal-tab-${tab}`}
              {...tabIntent[tab]}
              onClick={() => selectTab(tab)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                event.preventDefault()
                const nextIndex =
                  (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
                const nextTab = tabs[nextIndex]
                selectTab(nextTab)
                document.getElementById(`withdrawal-tab-${nextTab}`)?.focus()
              }}
            >
              {t(`tabs.${tab}`)}
            </button>
          )
        })}
      </div>

      <div
        id="withdrawal-panel-corridor"
        role="tabpanel"
        aria-labelledby="withdrawal-tab-corridor"
        className="ws-withdrawal-outcome"
        hidden={activeTab !== 'corridor'}
      >
        <dl className="ws-withdrawal-stats" data-testid="withdrawal-planner-stats">
          {stats.map((item) => (
            <div key={item.key} data-testid={`withdrawal-stat-${item.key}`}>
              <dt>
                {item.label}
                {item.tip && <InfoTip content={item.tip} label={item.label} side="bottom" />}
              </dt>
              <dd className="ws-withdrawal-stat-value">
                <AnimatedNumber
                  value={item.value}
                  format={item.format}
                  placeholder={item.placeholder}
                />
              </dd>
              <dd className="ws-withdrawal-stat-hint">{item.hint}</dd>
            </div>
          ))}
        </dl>
        <section className="ws-withdrawal-card" aria-labelledby="withdrawal-corridor-title">
          <LazyMount
            minHeight="var(--ws-withdrawal-chart-reserve)"
            fallback={
              <div className="ws-withdrawal-chart">
                {corridorHeading}
                <Skeleton
                  variant="chart"
                  height="calc(var(--ws-withdrawal-chart-h) + 64px)"
                  className="ws-withdrawal-chart-placeholder"
                />
              </div>
            }
          >
            {corridor ? (
              <SectionBoundary name="chart-corridor">
                <SpendingCorridorChart
                  title={corridorHeading}
                  points={corridor.points}
                  retirementAge={retirementAge}
                  pensionAge={mainPension(results?.params ?? params)?.startAge}
                  hasFloor={corridor.paths.hasFloor}
                  hasCeiling={corridor.paths.hasCeiling}
                  formatCurrency={formatCurrency}
                  formatCurrencyShort={formatCurrencyShort}
                />
              </SectionBoundary>
            ) : (
              <div className="ws-withdrawal-chart">
                {corridorHeading}
                <div className="ws-skeleton ws-withdrawal-chart-placeholder">
                  <span>{t('corridor.empty')}</span>
                </div>
              </div>
            )}
          </LazyMount>
        </section>
        {metrics && results && (
          <WithdrawalBreakdown results={results} metrics={metrics} displayReal={displayReal} />
        )}
      </div>

      <div
        id="withdrawal-panel-compare"
        role="tabpanel"
        aria-labelledby="withdrawal-tab-compare"
        hidden={activeTab !== 'compare'}
      >
        {comparisonOpened && (
          <SectionBoundary name="strategy-comparison">
            <StrategyComparison params={params} visible={activeTab === 'compare'} />
          </SectionBoundary>
        )}
      </div>

      <div
        id="withdrawal-panel-age"
        role="tabpanel"
        aria-labelledby="withdrawal-tab-age"
        hidden={activeTab !== 'age'}
      >
        {ageOpened && (
          <SectionBoundary name="retirement-age">
            <RetirementAgePlanner />
          </SectionBoundary>
        )}
      </div>
    </div>
  )
}

interface RuleSliderProps {
  id: string
  label: string
  value: number
  onValueChange: (value: number) => void
  min: number
  max: number
  step: number
  valueLabel: string
  minLabel: string
  maxLabel: string
}

/**
 * A rule parameter: label and live readout on one line, the slider, its
 * bounds. The id sits on the slider root (deep links and tests address
 * `#planner-… [role="slider"]`); the thumb is named by the visible label and
 * reads the formatted value.
 */
function RuleSlider({
  id,
  label,
  value,
  onValueChange,
  min,
  max,
  step,
  valueLabel,
  minLabel,
  maxLabel,
}: RuleSliderProps) {
  return (
    <div className="ws-withdrawal-slider">
      <div className="ws-withdrawal-slider-head">
        <label id={`${id}-label`} htmlFor={id}>
          {label}
        </label>
        <output htmlFor={id} aria-live="off" className="ws-withdrawal-readout">
          {valueLabel}
        </output>
      </div>
      <Slider
        id={id}
        value={[value]}
        onValueChange={([next]) => onValueChange(next)}
        min={min}
        max={max}
        step={step}
        aria-labelledby={`${id}-label`}
        aria-valuetext={valueLabel}
      />
      <div className="ws-withdrawal-slider-range" aria-hidden="true">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  )
}
