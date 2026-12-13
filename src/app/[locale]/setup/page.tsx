'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { taxContext } from '@/lib/simulation/engine'
import { AlertTriangle, ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useTranslations, useFormatter } from 'next-intl'
import { Link, useRouter } from '@/navigation'
import { Button } from '@/components/ui/button'
import {
  HISTORICAL_FIRST_YEAR,
  HISTORICAL_LAST_YEAR,
  HISTORICAL_PATH_COUNT,
} from '@/lib/simulation/data/historicalMarket'
import { OpeningGainField } from '@/components/forms/fields/OpeningGainField'
import { LabeledNumberInput, LabeledRateInput } from '@/components/forms/fields/LabeledNumberInput'
import { PlanTimeline } from '@/components/forms/fields/PlanTimeline'
import { sliderPercent } from '@/lib/utils/numberFormat'
import { setupPreviewRuns, WizardLiveResult } from '@/components/forms/WizardLiveResult'
import { retirementSliderRange, timelineIssues } from '@/lib/validation/fieldValidation'
import { WizardSliderField } from '@/components/forms/fields/WizardSliderField'
import { oneOffCreditLabel } from '@/lib/plans/flowWindow'
import { OneTimeIncomeList } from '@/components/forms/fields/OneTimeIncomeList'
import { CashFlowList } from '@/components/forms/fields/CashFlowList'
import {
  FlowGuardContext,
  leaveFlowEditor,
  type FlowEditorGuard,
} from '@/components/forms/fields/flowEditorGuard'
import {
  addOneOffIncome,
  oneOffIncomeEntries,
  updateOneOffIncome,
} from '@/components/forms/fields/oneOffIncomeFlows'
import { createFlowId, removeFlow, toggleFlow } from '@/lib/plans/flowOps'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import { buildCashFlowTemplates } from '@/components/forms/fields/cashFlowTemplates'
import { isUntouchedStarter } from '@/lib/stores/planSync'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import {
  setupCorrections,
  WizardEntryDialog,
  type SetupExit,
} from '@/components/forms/WizardEntryDialog'
import { focusSetupField } from '@/components/forms/focusSetupField'
import { WizardFinishDialog } from '@/components/forms/WizardFinishDialog'
import { planDisplayName } from '@/lib/plans/planName'
import type { CashFlow, OneTimeIncome } from '@/types'
import { WorkspaceAccountMenu, WorkspaceBrand } from '@/components/workspace/WorkspaceShell'
import { InfoTip } from '@/components/ui/info-tip'
import { cn } from '@/lib/utils'
import { safeGetItem, safeRemoveItem, safeSetItem } from '@/lib/storage/safeStorage'
import { hardenPersistence } from '@/lib/storage/hardenPersistence'
import { StorageNotice } from '@/components/errors/StorageNotice'
import { useMoney } from '@/lib/hooks/useMoney'
import { parseSetupProgress } from './setupProgress'
import '../simulation/workspace.css'
import './setup-shell.css'

// Before any component can set state: a full quota must not throw out of a
// store update (see `hardenPersistence`).
hardenPersistence()

const STEP_KEYS = ['personal', 'assets', 'expenses', 'market'] as const

const STORAGE_KEY = 'retirement-setup-progress'

function focusSetupStep(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true })
  // A phone in landscape can fit the preview and navigation but no
  // inputs below them. Reveal the step after an open chart folds away.
  if (heading && window.matchMedia('(max-width: 900px) and (max-height: 580px)').matches) {
    requestAnimationFrame(() => {
      if (heading === document.activeElement) {
        heading.closest('.setup-form')?.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
    })
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
}

export default function SetupPage() {
  const router = useRouter()
  /**
   * Finishing the wizard compiles and renders the dashboard route, which in
   * development is seconds of a frozen button and no feedback at all. The
   * transition keeps the click acknowledged (spinner on the button it was
   * aimed at, progress bar across the top) until the new route paints.
   */
  const [isNavigating, startNavigation] = useTransition()
  const t = useTranslations('setup')
  const tFlows = useTranslations('setup.cashFlows')
  const timing = useTranslations('workspace.timing')
  const tControls = useTranslations('parameterControls')
  const tStatus = useTranslations('stepStatus')
  const tPlans = useTranslations('plans')
  const tShell = useTranslations('setup.shell')
  const format = useFormatter()

  const params = useSimulationStore((state) => state.params)
  const updateParams = useSimulationStore((state) => state.updateParams)
  const setAutoRunSuspended = useSimulationStore((state) => state.setAutoRunSuspended)
  const plans = useSimulationStore((state) => state.plans)
  const activePlanId = useSimulationStore((state) => state.activePlanId)
  const isDirty = useSimulationStore((state) => state.isDirty)
  const [savePlanOpen, setSavePlanOpen] = useState(false)
  const [pendingExit, setPendingExit] = useState<SetupExit | null>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const [pensionField, setPensionField] = useState<string>()
  const budgetGuard = useRef<FlowEditorGuard['current']>(null)

  const activePlan = plans.find((plan) => plan.id === activePlanId) ?? plans[0]
  const activePlanName = activePlan ? planDisplayName(activePlan, tPlans) : ''
  // The default name survives a save. Only offer first-time naming
  // while the saved starter is untouched, independent of draft edits.
  const isFirstRun = Boolean(
    plans.length === 1 &&
    activePlan?.nameKey &&
    activePlan.createdAt === activePlan.updatedAt &&
    isUntouchedStarter(activePlan)
  )

  const [currentStep, setCurrentStep] = useState(0)
  const [progressPlan, setProgressPlan] = useState<string | null>(null)
  const progressLoaded = progressPlan === activePlanId
  const finished = useRef(false)
  const [completed, setCompleted] = useState<number[]>([])
  /**
   * Fields currently refusing what was typed. Out-of-range text never reaches
   * the store any more, so anything derived from the store has to admit it is
   * describing the last accepted value rather than the one on screen.
   */
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>({})
  const markInvalid = useCallback(
    (field: string, invalid: boolean) =>
      setInvalidFields((previous) =>
        Boolean(previous[field]) === invalid ? previous : { ...previous, [field]: invalid }
      ),
    []
  )

  const stepHeadingRef = useRef<HTMLHeadingElement>(null)
  const lastFocusedStepRef = useRef<number | null>(null)

  const steps = useMemo(
    () =>
      STEP_KEYS.map((key) => ({
        id: key,
        title: t(`steps.${key}.title`),
        short: t(`steps.${key}.short`),
        description: t(`steps.${key}.description`),
      })),
    [t]
  )

  const activeStepKey = STEP_KEYS[currentStep]

  const money = useMoney()
  const formatCurrency = money.full

  const formatPercent = (value: number, maximumFractionDigits = 1) =>
    format.number(value, {
      style: 'percent',
      minimumFractionDigits: 0,
      maximumFractionDigits,
    })

  const formatInteger = (value: number) =>
    format.number(value, { maximumFractionDigits: 0, minimumFractionDigits: 0 })

  // The hydrated plan can differ from the server default. A step belongs
  // to the plan it was visited on, including after a cloud plan switch.
  useEffect(() => {
    if (finished.current || activePlanId !== useSimulationStore.getState().activePlanId) return
    const saved = parseSetupProgress(safeGetItem(STORAGE_KEY), STEP_KEYS.length, activePlanId)
    setCurrentStep(saved?.currentStep ?? 0)
    setCompleted(saved?.completed ?? [])
    setProgressPlan(activePlanId)
  }, [activePlanId])

  // Auto-save currentStep to localStorage (for continuing where user left off)
  useEffect(() => {
    if (!progressLoaded || finished.current) return

    safeSetItem(
      STORAGE_KEY,
      JSON.stringify({
        planId: activePlanId,
        currentStep,
        completed,
        timestamp: Date.now(),
      })
    )
  }, [activePlanId, completed, currentStep, progressLoaded])

  useEffect(() => {
    setAutoRunSuspended(true)
    return () => {
      setAutoRunSuspended(false)
    }
  }, [setAutoRunSuspended])

  // Move focus to the step heading when the user changes steps so keyboard and
  // screen-reader users land at the start of the new content. The first value
  // seen after progress restore is the baseline, not a user action.
  useEffect(() => {
    if (!progressLoaded) return
    if (lastFocusedStepRef.current === null) {
      lastFocusedStepRef.current = currentStep
      return
    }
    if (lastFocusedStepRef.current === currentStep) return
    lastFocusedStepRef.current = currentStep
    // A direct jump to a pension has already focused its start input.
    if (pensionField) {
      setPensionField(undefined)
      if (document.activeElement?.id === pensionField) return
    }
    focusSetupStep(stepHeadingRef.current)
  }, [currentStep, progressLoaded, pensionField])

  const finishSetup = () => {
    // Data is already in simulation store, just clear progress and navigate
    finished.current = true
    safeRemoveItem(STORAGE_KEY)
    startNavigation(() => {
      router.push('/simulation')
    })
  }

  // The overview and a language switch can unmount fields with text
  // outside the draft. Let the reader compare it to the retained values.
  function confirmExit(destination: SetupExit['destination'], proceed: () => void) {
    const entries = setupCorrections()
    if (!entries.length) return false
    setPendingExit({ entries, destination, proceed })
    return true
  }

  // Refused text is local to the field. Leaving the step would unmount it
  // and silently replace the person's entry with the last accepted number.
  function canLeaveStep() {
    const field = document.querySelector<HTMLElement>('#setup-fields [aria-invalid="true"]')
    if (field) {
      focusSetupField(field)
      return false
    }
    if (activeStepKey === 'personal' && hasAgeError) {
      const timeline = document.getElementById('setup-age-issues')
      if (timeline) focusSetupField(timeline)
      return false
    }
    return true
  }

  const handleNext = () => {
    if (!canLeaveStep()) return
    if (currentStep < STEP_KEYS.length - 1) {
      leaveFlowEditor(budgetGuard, () => {
        setCompleted((done) => (done.includes(currentStep) ? done : [...done, currentStep]))
        setCurrentStep(currentStep + 1)
      })
      return
    }
    // A resumed setup can come from an incomplete timeline in the workspace.
    if (hasAgeError) {
      setCurrentStep(0)
      return
    }
    setSavePlanOpen(true)
  }

  function goToStep(index: number) {
    if (index === currentStep) return focusSetupStep(stepHeadingRef.current)
    if (canLeaveStep()) leaveFlowEditor(budgetGuard, () => setCurrentStep(index))
  }

  // The one-off list reads and writes the flow list itself (flows-first, as
  // the flow list does): the legacy `oneTimeIncomes` projection omits
  // switched-off incomes, which made them vanish here with no way back.
  const oneOffName = (flow: CashFlow) =>
    cashFlowDisplayName(flow, (key) => t(`cashFlows.defaults.${key}`))
  const oneOffIncomes = oneOffIncomeEntries(params.cashFlows, params.currentAge, oneOffName)

  const handleAddOneTimeIncome = (income: OneTimeIncome) => {
    updateParams({
      cashFlows: addOneOffIncome(params.cashFlows, income, createFlowId()),
    })
  }

  const handleUpdateOneTimeIncome = (id: string, income: OneTimeIncome) => {
    updateParams({
      cashFlows: updateOneOffIncome(params.cashFlows, id, income, oneOffName),
    })
  }

  const handleRemoveOneTimeIncome = (id: string) => {
    updateParams({ cashFlows: removeFlow(params.cashFlows, id) })
  }

  const handleToggleOneTimeIncome = (id: string) => {
    updateParams({ cashFlows: toggleFlow(params.cashFlows, id) })
  }

  const realReturn = (1 + params.averageROI) / (1 + params.averageInflation) - 1

  // Same helper the plan editor uses, so the wizard and the editor can never
  // disagree about whether four ages make sense.
  const ageIssues = timelineIssues({
    currentAge: params.currentAge,
    retirementAge: params.retirementAge,
    legalRetirementAge: params.legalRetirementAge,
    endAge: params.endAge,
  })
  const timelineStale = ['currentAge', 'legalRetirementAge', 'endAge', 'retirementAge'].some(
    (field) => invalidFields[field]
  )

  const ageRange = retirementSliderRange(params)
  const hasAgeError = ageIssues.some((issue) => issue.severity === 'error')
  const refused = Object.values(invalidFields).some(Boolean)
  const invalid = hasAgeError || refused
  // The full preview is a local choice for this plan size. A larger run
  // count should not schedule a heavy calculation until explicitly chosen.
  const [fullAt, setFullAt] = useState<number | null>(null)
  const previewRuns =
    fullAt === params.simulationRuns ? fullAt : setupPreviewRuns(params.simulationRuns)
  const usesHistory = params.marketModel === 'historical'
  const showSample = !usesHistory && !invalidFields.simulationRuns
  const controls = (label: string) => ({
    decrease: tControls('sliderControls.decrease', { label }),
    increase: tControls('sliderControls.increase', { label }),
  })

  const renderStepContent = () => {
    switch (activeStepKey) {
      case 'personal':
        return (
          <div className="setup-field-group">
            <div className="setup-ages">
              <LabeledNumberInput
                id="currentAge"
                label={t('personal.fields.currentAge.label')}
                value={params.currentAge}
                onChange={(value) => updateParams({ currentAge: value })}
                helpText={t('personal.fields.currentAge.help')}
                className="w-full"
                min={16}
                max={100}
                rangeMessage={t('validation.ageRange', { min: 16, max: 100 })}
                integer
                invalidMessage={t('validation.wholeAge')}
                onInvalidChange={(invalid) => markInvalid('currentAge', invalid)}
                validation={{
                  typicalMin: 20,
                  typicalMax: 70,
                  errorMessage: t('validation.ageRange', { min: 16, max: 100 }),
                  warningMessage: t('validation.typicalBetween', { min: 20, max: 70 }),
                }}
              />

              <LabeledNumberInput
                id="legalRetirementAge"
                label={timing('legalRetirementAge')}
                value={params.legalRetirementAge}
                onChange={(value) => updateParams({ legalRetirementAge: value })}
                helpText={t('personal.fields.legalRetirementAge.help')}
                tooltip={t('personal.fields.legalRetirementAge.tooltip')}
                className="w-full"
                min={60}
                max={75}
                rangeMessage={t('validation.ageRange', { min: 60, max: 75 })}
                integer
                invalidMessage={t('validation.wholeAge')}
                onInvalidChange={(invalid) => markInvalid('legalRetirementAge', invalid)}
                validation={{
                  typicalMin: 65,
                  typicalMax: 70,
                  errorMessage: t('validation.ageRange', { min: 60, max: 75 }),
                  warningMessage: t('validation.typicalBetween', { min: 65, max: 70 }),
                }}
              />
              <LabeledNumberInput
                id="endAge"
                label={timing('endAge')}
                value={params.endAge}
                onChange={(value) => updateParams({ endAge: value })}
                helpText={t('personal.fields.endAge.help')}
                tooltip={t('personal.fields.endAge.tooltip')}
                className="w-full"
                min={65}
                max={110}
                rangeMessage={t('validation.ageRange', { min: 65, max: 110 })}
                integer
                invalidMessage={t('validation.wholeAge')}
                onInvalidChange={(invalid) => markInvalid('endAge', invalid)}
                validation={{
                  typicalMin: 85,
                  typicalMax: 100,
                  errorMessage: t('validation.ageRange', { min: 65, max: 110 }),
                  warningMessage: t('validation.typicalBetween', { min: 85, max: 100 }),
                }}
              />
            </div>

            <WizardSliderField
              className="setup-slider"
              id="retirementAge"
              kind="age"
              markInvalid={markInvalid}
              stepControls={{ decrease: timing('earlier'), increase: timing('later') }}
              label={timing('retirementAge')}
              value={params.retirementAge}
              range={ageRange}
              onValueChange={(value) => updateParams({ retirementAge: value })}
              min={ageRange.min}
              max={ageRange.max}
              disabled={ageRange.disabled}
              step={1}
              valueLabel={t('personal.fields.retirementAge.valueLabel', {
                value: formatInteger(params.retirementAge),
              })}
              minLabel={formatInteger(ageRange.min)}
              maxLabel={formatInteger(ageRange.max)}
              helpText={t('personal.fields.retirementAge.help')}
              meta={
                <PlanTimeline
                  params={params}
                  setup
                  stale={timelineStale || hasAgeError}
                  onEditPension={(id) => {
                    if (!canLeaveStep()) return
                    setPensionField(`cashflow-start-${id}`)
                    setCurrentStep(STEP_KEYS.indexOf('expenses'))
                  }}
                />
              }
            />

            {ageIssues.length > 0 && (
              <div
                role={hasAgeError ? 'alert' : 'status'}
                id="setup-age-issues"
                tabIndex={-1}
                data-testid="wizard-timeline-issues"
                className={cn(
                  'rounded-sm flex items-start gap-3 border px-4 py-3',
                  ageIssues.some((issue) => issue.severity === 'error')
                    ? 'border-danger bg-danger/10'
                    : 'border-viz-orange bg-viz-orange/10'
                )}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-viz-orange" />
                <div className="space-y-1 text-xs font-medium leading-relaxed text-ink">
                  {ageIssues.map((issue) => (
                    <p key={issue.id}>{t(`validation.${issue.id}`)}</p>
                  ))}
                </div>
              </div>
            )}
          </div>
        )

      case 'assets':
        return (
          <div className="setup-field-group">
            <div className="setup-assets">
              <LabeledNumberInput
                id="currentAssets"
                label={t('assets.fields.currentAssets.label')}
                value={params.currentAssets}
                onChange={(value) => updateParams({ currentAssets: value })}
                helpText={t('assets.fields.currentAssets.help')}
                className="w-full"
                unit={t('units.currency')}
                groupThousands
                min={0}
                rangeMessage={t('validation.nonNegative')}
                invalidMessage={t('validation.wholeEuros')}
                onInvalidChange={(invalid) => markInvalid('currentAssets', invalid)}
                validation={{
                  typicalMax: 10_000_000,
                  errorMessage: t('validation.nonNegative'),
                  warningMessage: t('validation.typicalBetween', {
                    min: formatCurrency(0),
                    max: formatCurrency(10_000_000),
                  }),
                }}
              />

              <OpeningGainField
                id="initialUnrealizedGain"
                assets={params.currentAssets}
                gain={params.initialUnrealizedGain}
                onChange={(value) => updateParams({ initialUnrealizedGain: value })}
                onInvalidChange={(invalid) => markInvalid('initialUnrealizedGain', invalid)}
              />
              <LabeledNumberInput
                id="annualSavings"
                label={t('assets.fields.annualSavings.label')}
                value={params.annualSavings}
                onChange={(value) => updateParams({ annualSavings: value })}
                helpText={t('assets.fields.annualSavings.help')}
                className="w-full"
                unit={t('units.currency')}
                groupThousands
                min={0}
                rangeMessage={t('validation.nonNegative')}
                invalidMessage={t('validation.wholeEuros')}
                onInvalidChange={(invalid) => markInvalid('annualSavings', invalid)}
                validation={{
                  typicalMax: 200_000,
                  errorMessage: t('validation.nonNegative'),
                  warningMessage: t('validation.typicalBetween', {
                    min: formatCurrency(0),
                    max: formatCurrency(200_000),
                  }),
                }}
              />

              <LabeledRateInput
                id="annualSavingsGrowthRate"
                label={t('assets.fields.annualSavingsGrowthRate.label')}
                value={params.annualSavingsGrowthRate}
                onChange={(value) => updateParams({ annualSavingsGrowthRate: value })}
                helpText={t('assets.fields.annualSavingsGrowthRate.help')}
                className="w-full"
                unit={t('units.percentPerYear')}
                min={-10}
                max={20}
                rangeMessage={t('validation.range', { min: -10, max: 20 })}
                invalidMessage={t('validation.invalidPercent')}
                onInvalidChange={(invalid) => markInvalid('annualSavingsGrowthRate', invalid)}
                validation={{
                  typicalMin: 0,
                  typicalMax: 5,
                  errorMessage: t('validation.typicalBetween', {
                    min: formatPercent(-0.1, 0),
                    max: formatPercent(0.2, 0),
                  }),
                  warningMessage: t('validation.typicalBetween', {
                    min: formatPercent(0, 0),
                    max: formatPercent(0.05, 0),
                  }),
                }}
              />
            </div>

            <OneTimeIncomeList
              incomes={oneOffIncomes}
              minAge={params.currentAge}
              maxAge={params.endAge}
              defaultAge={params.retirementAge}
              creditLabel={(age) =>
                oneOffCreditLabel(
                  age,
                  params.currentAge,
                  params.endAge,
                  params.oneOffIncomeTiming,
                  tFlows
                )
              }
              onAdd={handleAddOneTimeIncome}
              onUpdate={handleUpdateOneTimeIncome}
              onRemove={handleRemoveOneTimeIncome}
              onToggle={handleToggleOneTimeIncome}
            />
          </div>
        )

      case 'expenses': {
        const templates = buildCashFlowTemplates((key) => t(`cashFlows.templates.items.${key}`), {
          currentAge: params.currentAge,
          retirementAge: params.retirementAge,
          legalRetirementAge: params.legalRetirementAge,
          endAge: params.endAge,
        })

        return (
          <div className="space-y-5">
            <CashFlowList
              reveal={pensionField ? { seq: 1, fieldId: pensionField } : undefined}
              flows={params.cashFlows ?? []}
              currentAge={params.currentAge}
              retirementAge={params.retirementAge}
              legalRetirementAge={params.legalRetirementAge}
              endAge={params.endAge}
              tax={taxContext(params)}
              templates={templates}
              onChange={(cashFlows) => updateParams({ cashFlows })}
            />
          </div>
        )
      }

      case 'market':
        return (
          <div className="setup-field-group">
            {usesHistory && (
              <p className="setup-info" data-testid="setup-historical">
                {tControls('fields.marketModel.historicalNotice', {
                  count: formatInteger(HISTORICAL_PATH_COUNT),
                  from: HISTORICAL_FIRST_YEAR,
                  to: HISTORICAL_LAST_YEAR,
                })}
              </p>
            )}
            <WizardSliderField
              className="setup-slider"
              id="averageROI"
              kind="percent"
              markInvalid={markInvalid}
              disabled={usesHistory}
              stepControls={controls(t('market.averageROI.label'))}
              label={t('market.averageROI.label')}
              value={sliderPercent(params.averageROI)}
              onValueChange={(value) => updateParams({ averageROI: value / 100 })}
              min={3}
              max={12}
              step={0.25}
              valueLabel={formatPercent(params.averageROI, 2)}
              minLabel={formatPercent(0.03, 0)}
              maxLabel={formatPercent(0.12, 0)}
              helpText={t('market.averageROI.help')}
            />

            <WizardSliderField
              className="setup-slider"
              id="averageInflation"
              kind="percent"
              markInvalid={markInvalid}
              disabled={usesHistory}
              stepControls={controls(t('market.averageInflation.label'))}
              label={t('market.averageInflation.label')}
              value={sliderPercent(params.averageInflation)}
              onValueChange={(value) => updateParams({ averageInflation: value / 100 })}
              min={1}
              max={6}
              step={0.1}
              valueLabel={formatPercent(params.averageInflation, 2)}
              minLabel={formatPercent(0.01, 0)}
              maxLabel={formatPercent(0.06, 0)}
              helpText={t('market.averageInflation.help')}
            />

            {!usesHistory && (
              <div className="setup-real-return">
                <span>{t('market.realReturn')}</span>
                <strong>
                  {invalidFields.averageROI || invalidFields.averageInflation
                    ? '—'
                    : formatPercent(realReturn, 2)}
                </strong>
              </div>
            )}

            <WizardSliderField
              className="setup-slider"
              id="simulationRuns"
              kind="count"
              markInvalid={markInvalid}
              disabled={usesHistory}
              stepControls={controls(t('market.simulationRuns.label'))}
              label={t('market.simulationRuns.label')}
              value={params.simulationRuns}
              onValueChange={(value) => {
                if (value !== params.simulationRuns) setFullAt(null)
                updateParams({ simulationRuns: value })
              }}
              min={100}
              max={10000}
              step={100}
              valueLabel={formatInteger(params.simulationRuns)}
              minLabel={formatInteger(100)}
              maxLabel={formatInteger(10000)}
              helpText={t('market.simulationRuns.help')}
              detailId={showSample ? 'setup-run-count' : undefined}
              meta={
                showSample && (
                  <p className="setup-run-count" id="setup-run-count" data-testid="setup-run-count">
                    {t(
                      previewRuns === params.simulationRuns
                        ? 'market.simulationRuns.same'
                        : 'market.simulationRuns.sample',
                      {
                        preview: formatInteger(previewRuns),
                        total: formatInteger(params.simulationRuns),
                      }
                    )}
                  </p>
                )
              }
            />
          </div>
        )

      default:
        return null
    }
  }

  const progressPercent = Math.round(((currentStep + 1) / steps.length) * 100)
  const progressLabel = t('progress.step', { current: currentStep + 1, total: steps.length })
  const last = currentStep === steps.length - 1

  return (
    <div className="retirement-workspace workspace-setup">
      {/* Route-transition indicator: the dashboard route can take a moment to
          compile and render, and without this the wizard simply appears to
          have swallowed the click. */}
      {isNavigating && (
        <div
          role="status"
          aria-live="polite"
          data-testid="route-transition"
          className="fixed inset-x-0 top-0 z-[60] h-1 overflow-hidden bg-ink/10"
        >
          <span className="block h-full w-1/3 animate-route-progress bg-accent" />
          <span className="sr-only">{t('finish.opening')}</span>
        </div>
      )}

      <header className="workspace-toolbar setup-toolbar">
        <WorkspaceBrand />
        {/* Which plan this session is editing — the wizard writes to a
              working copy, never straight into the stored plan. The chip is
              marked while that copy differs from the saved plan. */}
        <div className="workspace-plan-picker setup-plan">
          <span className="workspace-plan-label">{tShell('planLabel')}</span>
          <span
            data-testid="wizard-plan-context"
            data-dirty={isDirty || undefined}
            className="setup-plan-chip"
          >
            <strong>{activePlanName}</strong>
            {isDirty && <em>{t('planContext.unsaved')}</em>}
            <InfoTip
              content={t('planContext.hint')}
              label={t('planContext.editing', { name: activePlanName })}
              side="bottom"
              iconClassName="h-3 w-3"
            />
          </span>
        </div>
        <div className="workspace-actions">
          <Link
            href="/simulation"
            className="workspace-button"
            data-testid="setup-overview-link"
            onNavigate={(event) => {
              const navigate = () => router.push('/simulation')
              if (confirmExit('overview', navigate)) {
                event.preventDefault()
              } else if (budgetGuard.current) {
                event.preventDefault()
                leaveFlowEditor(budgetGuard, navigate)
              }
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {isFirstRun ? tShell('skipToOverview') : tShell('backToOverview')}
          </Link>
          <WorkspaceAccountMenu
            testId="setup-menu"
            guard={budgetGuard}
            onLanguageRequest={
              refused
                ? (navigate) => {
                    if (!confirmExit('language', navigate)) navigate()
                  }
                : undefined
            }
          />
        </div>
      </header>
      <nav className="setup-navigation" id="navigation" aria-label={t('progress.stepsLabel')}>
        <div className="setup-progress">
          <h1>{t('header.title')}</h1>
          <span>{progressLabel}</span>
          <div
            className="setup-progress-bar"
            role="progressbar"
            aria-label={t('header.title')}
            aria-valuetext={progressLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
          >
            <div style={{ width: progressPercent + '%' }} />
          </div>
        </div>
        <ol aria-label={t('progress.stepsLabel')} className="setup-steps">
          {steps.map((step, index) => {
            const active = index === currentStep
            const done = completed.includes(index) && !active
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => goToStep(index)}
                  aria-current={active ? 'step' : undefined}
                  data-state={active ? 'active' : done ? 'done' : 'todo'}
                >
                  <span className="setup-step-marker">
                    {done ? <Check size={15} aria-hidden="true" /> : index + 1}
                  </span>
                  <span className="setup-step-short">{step.short}</span>
                  <span className="setup-step-title">{step.title}</span>
                  <span className="sr-only">
                    {tStatus(active ? 'current' : done ? 'completed' : 'notStarted')}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
      <main id="main-content" className="workspace-content setup-main">
        <StorageNotice />
        <WizardLiveResult
          invalid={invalid}
          step={activeStepKey}
          runCount={previewRuns}
          onChoose={(full) => setFullAt(full ? params.simulationRuns : null)}
        />
        <section className="setup-content">
          <div className="setup-form theme-active-step-card">
            <header className="setup-step-heading">
              <h2 id="setup-step-heading" ref={stepHeadingRef} tabIndex={-1}>
                {steps[currentStep].title}
              </h2>
              <p>{steps[currentStep].description}</p>
            </header>
            <fieldset
              key={activeStepKey}
              id="setup-fields"
              disabled={!progressLoaded}
              aria-labelledby="setup-step-heading"
              className="animate-step-in"
            >
              <FlowGuardContext.Provider value={budgetGuard}>
                {renderStepContent()}
              </FlowGuardContext.Provider>
            </fieldset>
          </div>
          <div className="theme-wizard-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => goToStep(currentStep - 1)}
              disabled={currentStep === 0 || !progressLoaded}
            >
              <ArrowLeft size={16} aria-hidden="true" /> {t('buttons.back')}
            </Button>
            {!last && <span>{t('buttons.upNext', { step: steps[currentStep + 1].title })}</span>}
            <Button ref={nextButton} type="button" onClick={handleNext} disabled={!progressLoaded}>
              {t(last ? 'buttons.complete' : 'buttons.next')}
              {last ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <ArrowRight size={16} aria-hidden="true" />
              )}
            </Button>
          </div>
        </section>
      </main>

      {pendingExit && (
        <WizardEntryDialog pending={pendingExit} close={() => setPendingExit(null)} />
      )}
      <WizardFinishDialog
        open={savePlanOpen}
        onOpenChange={setSavePlanOpen}
        firstRun={isFirstRun}
        pending={isNavigating}
        returnFocusRef={nextButton}
        name={activePlanName}
        onFinish={finishSetup}
      />
    </div>
  )
}
