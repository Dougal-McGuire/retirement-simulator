'use client'

import { useReducer } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight } from 'lucide-react'
import { HOUSEHOLD_TYPES, MARKET_MODELS } from '@/types'
import { InfoTip } from '@/components/ui/info-tip'
import { LabeledNumberInput, LabeledRateInput } from '@/components/forms/fields/LabeledNumberInput'
import { EquityGlideSparkline } from '@/components/charts/EquityGlideSparkline'
import { mainPension } from '@/lib/insights/ledger'
import { pensionYearAmounts } from '@/lib/simulation/planInsights'
import { annualTaxAllowance, geometricMeanFromArithmetic } from '@/lib/simulation/engine'
import {
  LATEST_BASE_RATE,
  MAX_ADVANCE_TAX_BASE_RATE,
  advanceTaxToday,
} from '@/lib/simulation/advanceTax'
import { expectedRealReturn } from '@/lib/simulation/realReturn'
import {
  HISTORICAL_FIRST_YEAR,
  HISTORICAL_LAST_YEAR,
  HISTORICAL_PATH_COUNT,
} from '@/lib/simulation/data/historicalMarket'
import { useSimulationParams, useUpdateParams } from '@/lib/stores/simulationStore'
import { useUsableResults } from '@/components/workspace/useUsableResults'
import { useWorkspace } from '@/components/workspace/WorkspaceProvider'
import { sliderPercent } from '@/lib/utils/numberFormat'
import { PlanSliderField } from './PlanSliderField'
import { PanelGroupBody, PresetRow, useEditorFormat, useInvalidFields } from './shared'

export const INVESTMENT_PRESETS = [
  { key: 'defensive', values: { averageROI: 0.055, roiVolatility: 0.1 } },
  { key: 'historical', values: { averageROI: 0.075, roiVolatility: 0.15 } },
  { key: 'growth', values: { averageROI: 0.095, roiVolatility: 0.2 } },
] as const

export const INFLATION_PRESETS = [
  { key: 'low', values: { averageInflation: 0.018, inflationVolatility: 0.005 } },
  { key: 'target', values: { averageInflation: 0.025, inflationVolatility: 0.008 } },
  { key: 'elevated', values: { averageInflation: 0.035, inflationVolatility: 0.012 } },
] as const

/** Panel `market`: Markt & Steuern. */
export function MarketGroup() {
  const t = useTranslations('planEditor')
  const tSetup = useTranslations('setup')
  const tControls = useTranslations('parameterControls')
  const tTax = useTranslations('parameterControls.fields.tax')
  const tWorkspace = useTranslations('workspace.editPanel')
  const { markInvalid, invalidFields } = useInvalidFields()
  // Reapplying a preset can leave the model unchanged. Discard only
  // refused entries for that pair, even when the values already match.
  const refusedReturns = invalidFields['editor-averageROI'] || invalidFields['editor-roiVolatility']
  const refusedInflation =
    invalidFields['editor-averageInflation'] || invalidFields['editor-inflationVolatility']
  const [returnsKey, resetReturns] = useReducer((key: number) => key + 1, 0)
  const [inflationKey, resetInflation] = useReducer((key: number) => key + 1, 0)
  const params = useSimulationParams()
  const results = useUsableResults()
  const updateParams = useUpdateParams()
  const { openEditor } = useWorkspace()
  const { formatCurrency, formatPercent, formatInteger, numberRange, invalidPercent } =
    useEditorFormat()

  const realReturn = expectedRealReturn(params)
  const geometricReturn = geometricMeanFromArithmetic(params.averageROI, params.roiVolatility)
  // Historical mode takes returns, volatility and inflation from the record, so
  // those inputs are shown but inert rather than hidden — a plan's assumptions
  // should not silently vanish when you flip a switch.
  const usesHistory = params.marketModel === 'historical'
  const glideOn = params.glidePathEnabled

  const investmentPresetKey = INVESTMENT_PRESETS.find(
    (preset) =>
      sliderPercent(params.averageROI) === sliderPercent(preset.values.averageROI) &&
      sliderPercent(params.roiVolatility) === sliderPercent(preset.values.roiVolatility)
  )?.key

  const inflationPresetKey = INFLATION_PRESETS.find(
    (preset) =>
      sliderPercent(params.averageInflation) === sliderPercent(preset.values.averageInflation) &&
      sliderPercent(params.inflationVolatility) === sliderPercent(preset.values.inflationVolatility)
  )?.key

  // Tax readouts. The drag is measured by the engine over every simulated
  // future rather than re-derived here, so the number the editor promises is
  // the number the projection actually paid.
  const effectiveAllowance = annualTaxAllowance(params)
  const advance = advanceTaxToday(params, effectiveAllowance)
  const pension = mainPension(params)
  const amounts = pension && pensionYearAmounts(params, pension.startAge)
  const taxDrag = results?.withdrawalTaxDrag

  return (
    <PanelGroupBody
      id="plan-editor-market"
      statsStale={Object.values(invalidFields).some(Boolean)}
      statsStaleNote={t('sections.staleStats')}
      stats={
        usesHistory
          ? [
              {
                label: tControls('fields.marketModel.label'),
                value: tControls('fields.marketModel.options.historical.label'),
                hint: `${HISTORICAL_FIRST_YEAR}–${HISTORICAL_LAST_YEAR}`,
              },
              {
                label: tControls('fields.marketModel.pathsLabel'),
                value: formatInteger(HISTORICAL_PATH_COUNT),
                hint: tControls('fields.marketModel.pathsHint'),
              },
              {
                label: tControls('fields.glidePath.label'),
                value: glideOn ? tControls('toggle.on') : tControls('toggle.off'),
                hint: glideOn
                  ? `${formatPercent(params.equityAllocationStart, 2)} → ${formatPercent(params.equityAllocationEnd, 2)}`
                  : undefined,
              },
            ]
          : [
              {
                label: t('summary.realReturn'),
                value: formatPercent(realReturn, 1),
              },
              {
                label: glideOn
                  ? tControls('fields.glidePath.equitySleeveLabel', {
                      label: tControls('fields.roiVolatility.label'),
                    })
                  : tControls('fields.roiVolatility.label'),
                value: `± ${formatPercent(params.roiVolatility, 2)}`,
                hint: glideOn
                  ? `${formatPercent(params.equityAllocationStart, 2)} → ${formatPercent(params.equityAllocationEnd, 2)}`
                  : undefined,
              },
              {
                label: tControls('fields.simulationRuns.label'),
                value: formatInteger(params.simulationRuns),
              },
            ]
      }
    >
      <div className="ws-field-group" id="editor-marketModel" data-testid="market-model-switch">
        <span className="ws-group-label">{tControls('fields.marketModel.label')}</span>
        <div className="ws-choices" data-columns="2" role="group">
          {MARKET_MODELS.map((model) => {
            const isSelected = params.marketModel === model
            return (
              <button
                key={model}
                type="button"
                aria-pressed={isSelected}
                data-testid={`market-model-${model}`}
                onClick={() => updateParams({ marketModel: model })}
                className="ws-choice"
              >
                <span className="ws-choice-title">
                  {tControls(`fields.marketModel.options.${model}.label`)}
                </span>
                <span className="ws-choice-detail">
                  {tControls(`fields.marketModel.options.${model}.description`)}
                </span>
              </button>
            )
          })}
        </div>
        {usesHistory && (
          <p className="ws-callout" data-testid="market-model-historical-notice">
            {tControls('fields.marketModel.historicalNotice', {
              count: formatInteger(HISTORICAL_PATH_COUNT),
              from: HISTORICAL_FIRST_YEAR,
              to: HISTORICAL_LAST_YEAR,
            })}
          </p>
        )}
      </div>

      <PresetRow
        label={tControls('presets.investment.title')}
        activeKey={refusedReturns ? undefined : investmentPresetKey}
        disabled={usesHistory}
        options={INVESTMENT_PRESETS.map((preset) => ({
          key: preset.key,
          label: tControls(`presets.investment.items.${preset.key}.name`),
          detail: `${formatPercent(preset.values.averageROI)} · σ ${formatPercent(preset.values.roiVolatility)}`,
        }))}
        onSelect={(key) => {
          const preset = INVESTMENT_PRESETS.find((entry) => entry.key === key)
          if (preset) {
            if (refusedReturns) resetReturns()
            updateParams({ ...preset.values })
          }
        }}
      />

      <div key={returnsKey} className="ws-slider-pair grid gap-x-5 gap-y-6 @md:grid-cols-2">
        <PlanSliderField
          markInvalid={markInvalid}
          field="averageROI"
          disabled={usesHistory}
          label={
            glideOn
              ? tControls('fields.glidePath.equitySleeveLabel', {
                  label: tWorkspace('meanReturn'),
                })
              : tWorkspace('meanReturn')
          }
          value={sliderPercent(params.averageROI)}
          onValueChange={(value) => updateParams({ averageROI: value / 100 })}
          min={3}
          max={12}
          step={0.25}
          valueLabel={formatPercent(params.averageROI, 2)}
          minLabel={formatPercent(0.03, 0)}
          maxLabel={formatPercent(0.12, 0)}
          helpText={tControls('fields.averageROI.tooltip')}
          meta={
            <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
              {tControls('fields.averageROI.cagrHint', {
                cagr: formatPercent(geometricReturn, 2),
                volatility: formatPercent(params.roiVolatility, 2),
              })}
            </p>
          }
        />
        <PlanSliderField
          markInvalid={markInvalid}
          field="roiVolatility"
          disabled={usesHistory}
          label={
            glideOn
              ? tControls('fields.glidePath.equitySleeveLabel', {
                  label: tWorkspace('returnVolatility'),
                })
              : tWorkspace('returnVolatility')
          }
          value={sliderPercent(params.roiVolatility)}
          onValueChange={(value) => updateParams({ roiVolatility: value / 100 })}
          min={2}
          max={25}
          step={0.5}
          valueLabel={formatPercent(params.roiVolatility, 2)}
          minLabel={formatPercent(0.02, 0)}
          maxLabel={formatPercent(0.25, 0)}
          helpText={tControls('fields.roiVolatility.tooltip')}
          meta={
            <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
              {tControls('fields.roiVolatility.range', {
                range: '68%',
                lower: formatPercent(params.averageROI - params.roiVolatility, 2),
                upper: formatPercent(params.averageROI + params.roiVolatility, 2),
              })}
            </p>
          }
        />
        <LabeledRateInput
          id="editor-annualCostRate"
          label={tControls('fields.annualCostRate.label')}
          value={params.annualCostRate}
          onChange={(value) => updateParams({ annualCostRate: value })}
          helpText={tControls('fields.annualCostRate.tooltip')}
          className="w-full"
          unit={tSetup('units.percentPerYear')}
          min={0}
          max={5}
          rangeMessage={numberRange(0, 5)}
          invalidMessage={invalidPercent}
          onInvalidChange={(invalid) => markInvalid('editor-annualCostRate', invalid)}
          meta={
            params.annualCostRate > 0
              ? tControls('fields.annualCostRate.inEuros', {
                  assets: formatCurrency(params.currentAssets),
                  amount: formatCurrency(params.currentAssets * params.annualCostRate),
                })
              : tControls('fields.annualCostRate.typical')
          }
        />
      </div>

      <PresetRow
        label={tControls('presets.inflation.title')}
        activeKey={refusedInflation ? undefined : inflationPresetKey}
        disabled={usesHistory}
        options={INFLATION_PRESETS.map((preset) => ({
          key: preset.key,
          label: tControls(`presets.inflation.items.${preset.key}.name`),
          detail: `${formatPercent(preset.values.averageInflation)} · σ ${formatPercent(preset.values.inflationVolatility)}`,
        }))}
        onSelect={(key) => {
          const preset = INFLATION_PRESETS.find((entry) => entry.key === key)
          if (preset) {
            if (refusedInflation) resetInflation()
            updateParams({ ...preset.values })
          }
        }}
      />

      <div className="grid gap-x-5 gap-y-6 @md:grid-cols-2">
        <PlanSliderField
          markInvalid={markInvalid}
          key={inflationKey}
          field="averageInflation"
          disabled={usesHistory}
          label={tWorkspace('meanInflation')}
          value={sliderPercent(params.averageInflation)}
          onValueChange={(value) => updateParams({ averageInflation: value / 100 })}
          min={1}
          max={6}
          step={0.1}
          valueLabel={formatPercent(params.averageInflation, 2)}
          minLabel={formatPercent(0.01, 0)}
          maxLabel={formatPercent(0.06, 0)}
        />
        <LabeledNumberInput
          id="editor-simulationRuns"
          disabled={usesHistory}
          label={tControls('fields.simulationRuns.label')}
          value={params.simulationRuns}
          onChange={(value) => updateParams({ simulationRuns: value })}
          helpText={tControls('fields.simulationRuns.tooltip')}
          meta={
            usesHistory ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {tControls('fields.marketModel.runsIgnored', {
                  count: formatInteger(HISTORICAL_PATH_COUNT),
                })}
              </p>
            ) : undefined
          }
          className="w-full"
          groupThousands
          min={100}
          max={10000}
          rangeMessage={numberRange(100, 10000)}
          invalidMessage={tSetup('validation.wholeNumber')}
        />
      </div>

      <div className="ws-module-stack">
        <div
          className="ws-module-card"
          data-testid="glide-path-block"
          data-active={glideOn ? 'true' : undefined}
        >
          <div className="ws-module-card-head">
            <div className="ws-module-card-title">
              <span>{tControls('fields.glidePath.label')}</span>
              <InfoTip
                content={tControls('fields.glidePath.description')}
                label={tControls('fields.glidePath.label')}
                side="bottom"
              />
            </div>
            <button
              type="button"
              id="editor-glidePathEnabled"
              role="switch"
              aria-checked={glideOn}
              data-testid="glide-path-toggle"
              onClick={() => updateParams({ glidePathEnabled: !glideOn })}
              className="ws-switch"
            >
              <span aria-hidden="true" className="ws-switch-track" />
              {glideOn
                ? `${formatPercent(params.equityAllocationStart, 2)} → ${formatPercent(params.equityAllocationEnd, 2)}`
                : tControls('toggle.off')}
            </button>
          </div>

          {glideOn && (
            <div className="ws-module-card-body">
              <div className="ws-slider-pair grid gap-x-5 gap-y-6 @md:grid-cols-2">
                <PlanSliderField
                  markInvalid={markInvalid}
                  field="equityAllocationStart"
                  label={tControls('fields.glidePath.start')}
                  value={sliderPercent(params.equityAllocationStart)}
                  onValueChange={(value) => updateParams({ equityAllocationStart: value / 100 })}
                  min={0}
                  max={100}
                  step={5}
                  valueLabel={formatPercent(params.equityAllocationStart, 2)}
                  minLabel={formatPercent(0, 0)}
                  maxLabel={formatPercent(1, 0)}
                />
                <PlanSliderField
                  markInvalid={markInvalid}
                  field="equityAllocationEnd"
                  label={tControls('fields.glidePath.end')}
                  value={sliderPercent(params.equityAllocationEnd)}
                  onValueChange={(value) => updateParams({ equityAllocationEnd: value / 100 })}
                  min={0}
                  max={100}
                  step={5}
                  valueLabel={formatPercent(params.equityAllocationEnd, 2)}
                  minLabel={formatPercent(0, 0)}
                  maxLabel={formatPercent(1, 0)}
                />
              </div>

              <EquityGlideSparkline
                params={params}
                label={tControls('fields.glidePath.sparklineLabel')}
                caption={tControls('fields.glidePath.sparklineCaption', {
                  start: formatPercent(params.equityAllocationStart, 2),
                  startAge: params.currentAge,
                  end: formatPercent(params.equityAllocationEnd, 2),
                  retirementAge: Math.max(params.currentAge, params.retirementAge),
                })}
              />

              <details className="ws-disclosure">
                <summary>{tControls('fields.glidePath.advanced')}</summary>
                <div className="ws-disclosure-body ws-number-grid grid gap-x-5 gap-y-6 @md:grid-cols-2">
                  <LabeledRateInput
                    id="editor-bondReturn"
                    disabled={usesHistory}
                    label={tControls('fields.glidePath.bondReturn')}
                    value={params.bondReturn}
                    onChange={(value) => updateParams({ bondReturn: value })}
                    className="w-full"
                    unit={tSetup('units.percentPerYear')}
                    min={-5}
                    max={15}
                    rangeMessage={numberRange(-5, 15)}
                    invalidMessage={invalidPercent}
                  />
                  <LabeledRateInput
                    id="editor-bondVolatility"
                    disabled={usesHistory}
                    label={tControls('fields.glidePath.bondVolatility')}
                    value={params.bondVolatility}
                    onChange={(value) => updateParams({ bondVolatility: value })}
                    className="w-full"
                    unit="%"
                    min={0}
                    max={30}
                    rangeMessage={numberRange(0, 30)}
                    invalidMessage={invalidPercent}
                  />
                </div>
                <p className="ws-subsection-note" style={{ paddingBottom: 16 }}>
                  {usesHistory
                    ? tControls('fields.glidePath.historicalNote')
                    : tControls('fields.glidePath.correlationNote')}
                </p>
              </details>
            </div>
          )}
        </div>

        <details className="ws-module-card" data-testid="tax-block" data-active="true">
          <summary>
            <span className="ws-module-card-title">{tTax('title')}</span>
            <span className="ws-module-card-summary">
              {formatPercent(params.capitalGainsTax / 100, 5)} ·{' '}
              {formatCurrency(effectiveAllowance)} · {formatPercent(params.equityFundExemption, 2)}
            </span>
          </summary>

          <div className="ws-module-card-body">
            <p className="ws-subsection-note">{tTax('description')}</p>

            <div className="ws-number-grid grid gap-x-5 gap-y-6 @md:grid-cols-2">
              <LabeledNumberInput
                id="editor-capitalGainsTax"
                decimalPercent
                label={tControls('fields.capitalGainsTax.label')}
                value={params.capitalGainsTax}
                onChange={(value) => updateParams({ capitalGainsTax: value })}
                helpText={tControls('fields.capitalGainsTax.tooltip')}
                className="w-full"
                unit="%"
                min={0}
                max={50}
                rangeMessage={numberRange(0, 50)}
                invalidMessage={invalidPercent}
              />
              <LabeledNumberInput
                id="editor-taxAllowanceAnnual"
                label={tTax('allowance.label')}
                value={params.taxAllowanceAnnual}
                onChange={(value) => updateParams({ taxAllowanceAnnual: value })}
                helpText={tTax('allowance.help')}
                className="w-full"
                unit={tSetup('units.currency')}
                groupThousands
                min={0}
                max={10000}
                rangeMessage={numberRange(0, 10000)}
                invalidMessage={tSetup('validation.wholeEuros')}
              />
            </div>

            <div
              className="ws-field-group"
              id="editor-householdType"
              data-testid="household-type-switch"
            >
              <span className="ws-group-label">{tTax('household.label')}</span>
              <div className="ws-choices" data-columns="2" role="group">
                {HOUSEHOLD_TYPES.map((type) => {
                  const isSelected = params.householdType === type
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={isSelected}
                      data-testid={`household-type-${type}`}
                      onClick={() => updateParams({ householdType: type })}
                      className="ws-choice"
                    >
                      <span className="ws-choice-title">
                        {tTax(`household.options.${type}.label`)}
                      </span>
                      <span className="ws-choice-detail">
                        {tTax(`household.options.${type}.description`)}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="ws-subsection-note">
                {tTax('allowance.effective', { amount: formatCurrency(effectiveAllowance) })}
              </p>
            </div>

            <PlanSliderField
              markInvalid={markInvalid}
              field="equityFundExemption"
              label={tTax('exemption.label')}
              value={sliderPercent(params.equityFundExemption)}
              onValueChange={(value) => updateParams({ equityFundExemption: value / 100 })}
              min={0}
              max={50}
              step={5}
              valueLabel={formatPercent(params.equityFundExemption, 2)}
              minLabel={formatPercent(0, 0)}
              maxLabel={formatPercent(0.5, 0)}
              helpText={tTax('exemption.help')}
            />

            <LabeledRateInput
              id="editor-advanceTaxBaseRate"
              label={tTax('advance.label')}
              value={params.advanceTaxBaseRate}
              onChange={(value) => updateParams({ advanceTaxBaseRate: value })}
              helpText={tTax('advance.help')}
              className="w-full"
              unit={tSetup('units.percentPerYear')}
              min={0}
              max={MAX_ADVANCE_TAX_BASE_RATE * 100}
              rangeMessage={numberRange(0, MAX_ADVANCE_TAX_BASE_RATE * 100)}
              invalidMessage={invalidPercent}
              onInvalidChange={(invalid) => markInvalid('editor-advanceTaxBaseRate', invalid)}
              meta={
                params.advanceTaxBaseRate > 0
                  ? tTax('advance.inEuros', {
                      assets: formatCurrency(params.currentAssets),
                      amount: formatCurrency(advance.amount),
                      tax: formatCurrency(advance.tax),
                    })
                  : tTax('advance.off', {
                      year: String(LATEST_BASE_RATE.year),
                      rate: formatPercent(LATEST_BASE_RATE.rate, 2),
                    })
              }
            />

            <details className="ws-disclosure">
              <summary>{tTax('pension.summary')}</summary>
              <div className="ws-disclosure-body ws-number-grid grid gap-x-5 gap-y-6 @md:grid-cols-2">
                <LabeledRateInput
                  id="editor-pensionTaxablePortion"
                  label={tTax('pension.taxablePortion.label')}
                  value={params.pensionTaxablePortion}
                  onChange={(value) => updateParams({ pensionTaxablePortion: value })}
                  helpText={tTax('pension.taxablePortion.help')}
                  className="w-full"
                  unit="%"
                  min={0}
                  max={100}
                  rangeMessage={numberRange(0, 100)}
                  invalidMessage={invalidPercent}
                />
                <LabeledRateInput
                  id="editor-pensionTaxRate"
                  label={tTax('pension.rate.label')}
                  value={params.pensionTaxRate}
                  onChange={(value) => updateParams({ pensionTaxRate: value })}
                  helpText={tTax('pension.rate.help')}
                  className="w-full"
                  unit="%"
                  min={0}
                  max={50}
                  rangeMessage={numberRange(0, 50)}
                  invalidMessage={invalidPercent}
                />
              </div>
              <p
                className="ws-subsection-note"
                style={{ paddingBottom: 16 }}
                data-testid="pension-net-readout"
              >
                {pension && amounts && amounts.gross > 0
                  ? tTax('pension.net', {
                      age: pension.startAge,
                      gross: formatCurrency(amounts.gross / 12),
                      net: formatCurrency(amounts.net / 12),
                      rate: formatPercent(amounts.net / amounts.gross, 1),
                    })
                  : tTax('pension.inactive')}
              </p>
            </details>

            <p className="ws-callout" data-testid="tax-drag-readout">
              <strong>{tTax('drag.label')}: </strong>
              {taxDrag === undefined
                ? tTax('drag.empty')
                : `${tTax('drag.value', { rate: formatPercent(taxDrag, 1) })} — ${tTax('drag.hint')}`}
            </p>
          </div>
        </details>

        <details className="ws-module-card" data-testid="market-inflation-advanced">
          <summary>
            <span className="ws-module-card-title">
              {tControls('fields.inflationVolatility.label')}
            </span>
            <span className="ws-module-card-summary">
              ± {formatPercent(params.inflationVolatility, 2)}
            </span>
          </summary>
          <div className="ws-module-card-body">
            <PlanSliderField
              markInvalid={markInvalid}
              key={inflationKey}
              field="inflationVolatility"
              disabled={usesHistory}
              label={tControls('fields.inflationVolatility.label')}
              value={sliderPercent(params.inflationVolatility)}
              onValueChange={(value) => updateParams({ inflationVolatility: value / 100 })}
              min={0.1}
              max={3}
              step={0.1}
              valueLabel={formatPercent(params.inflationVolatility, 2)}
              minLabel={formatPercent(0.001, 1)}
              maxLabel={formatPercent(0.03, 0)}
            />
          </div>
        </details>
      </div>

      {/* The withdrawal rule has its own section on the page (Entnahme): the
          corridor, the readouts and the four-strategy comparison do not fit in
          a side panel. The pointer goes there; `openEditor` closes the panel
          itself without returning focus to the Market card, which would
          otherwise race the jump for focus. */}
      <button
        type="button"
        className="ws-pointer"
        onClick={() => openEditor({ section: 'withdrawal' })}
      >
        <span>
          {t('groups.withdrawal.pointer', {
            strategy: tControls(
              `fields.withdrawalStrategy.options.${params.withdrawalStrategy}.label`
            ),
          })}
        </span>
        <span className="ws-pointer-link">
          {tWorkspace('toWithdrawal')}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </button>
    </PanelGroupBody>
  )
}
