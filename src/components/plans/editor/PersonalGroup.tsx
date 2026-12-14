'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle } from 'lucide-react'
import { PlanTimeline } from '@/components/forms/fields/PlanTimeline'
import { useWorkspace } from '@/components/workspace/WorkspaceProvider'
import { useBudgetEditor } from '@/components/workspace/useBudgetEditor'
import { LabeledNumberInput } from '@/components/forms/fields/LabeledNumberInput'
import { retirementSliderRange, timelineIssues } from '@/lib/validation/fieldValidation'
import { useSimulationParams, useUpdateParams } from '@/lib/stores/simulationStore'
import { PlanSliderField } from './PlanSliderField'
import { PanelGroupBody, useEditorFormat, useInvalidFields } from './shared'

/** Panel `person`: Person & Zeitachse. */
export function PersonalGroup() {
  const t = useTranslations('planEditor')
  const tSetup = useTranslations('setup')
  const timing = useTranslations('workspace.timing')
  const params = useSimulationParams()
  const updateParams = useUpdateParams()
  const { invalidFields, markInvalid } = useInvalidFields()
  const { formatInteger, ageRange } = useEditorFormat()

  const { openEditor } = useWorkspace()
  const { field, leave } = useBudgetEditor()
  function editPension(id: string) {
    const show = () => openEditor({ panel: 'flows', fieldId: `cashflow-start-${id}` })
    if (field === `cashflow-name-${id}`) show()
    else leave(show)
  }

  const range = retirementSliderRange(params)

  // Cross-field checks. The wizard has had this callout since the first
  // release; the editor let the same four ages contradict each other in
  // silence, which is where "retire at 67, currently 100" came from.
  const ageIssues = useMemo(
    () =>
      timelineIssues({
        currentAge: params.currentAge,
        retirementAge: params.retirementAge,
        legalRetirementAge: params.legalRetirementAge,
        endAge: params.endAge,
      }),
    [params.currentAge, params.retirementAge, params.legalRetirementAge, params.endAge]
  )
  const personalFieldsInvalid = [
    'editor-currentAge',
    'editor-legalRetirementAge',
    'editor-retirementAge',
    'editor-endAge',
  ].some((field) => invalidFields[field])

  return (
    <PanelGroupBody
      id="plan-editor-personal"
      statsStale={personalFieldsInvalid}
      statsStaleNote={t('sections.staleStats')}
    >
      {!personalFieldsInvalid && (
        <PlanTimeline
          params={params}
          stale={ageIssues.some((issue) => issue.severity === 'error')}
          onEditPension={editPension}
        />
      )}
      <div className="ws-time-fields">
        <LabeledNumberInput
          id="editor-currentAge"
          label={timing('currentAge')}
          value={params.currentAge}
          onChange={(value) => updateParams({ currentAge: value })}
          helpText={tSetup('personal.fields.currentAge.help')}
          className="w-full"
          min={16}
          max={100}
          rangeMessage={ageRange(16, 100)}
          integer
          invalidMessage={tSetup('validation.wholeAge')}
          onInvalidChange={(invalid) => markInvalid('editor-currentAge', invalid)}
        />
        <LabeledNumberInput
          id="editor-legalRetirementAge"
          label={timing('legalRetirementAge')}
          value={params.legalRetirementAge}
          onChange={(value) => updateParams({ legalRetirementAge: value })}
          helpText={tSetup('personal.fields.legalRetirementAge.help')}
          tooltip={tSetup('personal.fields.legalRetirementAge.tooltip')}
          className="w-full"
          min={60}
          max={75}
          rangeMessage={ageRange(60, 75)}
          integer
          invalidMessage={tSetup('validation.wholeAge')}
          onInvalidChange={(invalid) => markInvalid('editor-legalRetirementAge', invalid)}
        />
        <LabeledNumberInput
          id="editor-endAge"
          label={timing('endAge')}
          value={params.endAge}
          onChange={(value) => updateParams({ endAge: value })}
          helpText={tSetup('personal.fields.endAge.help')}
          tooltip={tSetup('personal.fields.endAge.tooltip')}
          className="w-full"
          min={65}
          max={110}
          rangeMessage={ageRange(65, 110)}
          integer
          invalidMessage={tSetup('validation.wholeAge')}
          onInvalidChange={(invalid) => markInvalid('editor-endAge', invalid)}
        />
      </div>

      <PlanSliderField
        markInvalid={markInvalid}
        field="retirementAge"
        currentAge={params.currentAge}
        className="ws-retirement-slider"
        stepControls={{ decrease: timing('earlier'), increase: timing('later') }}
        label={timing('retirementAge')}
        value={params.retirementAge}
        onValueChange={(value) => updateParams({ retirementAge: value })}
        range={range}
        min={range.min}
        max={range.max}
        disabled={range.disabled}
        step={1}
        valueLabel={formatInteger(params.retirementAge)}
        minLabel={formatInteger(range.min)}
        maxLabel={formatInteger(range.max)}
        helpText={tSetup('personal.fields.retirementAge.help')}
      />

      {ageIssues.length > 0 && (
        <div
          role="alert"
          data-testid="editor-timeline-issues"
          className="ws-callout ws-callout-row"
          data-tone={ageIssues.some((issue) => issue.severity === 'error') ? 'danger' : 'warn'}
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <div className="space-y-1">
            {ageIssues.map((issue) => (
              <p key={issue.id}>{tSetup(`validation.${issue.id}`)}</p>
            ))}
          </div>
        </div>
      )}
    </PanelGroupBody>
  )
}
