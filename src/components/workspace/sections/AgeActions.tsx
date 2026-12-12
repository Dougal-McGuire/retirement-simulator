import { useRef, useState } from 'react'
import { ArrowRight, CopyPlus, Table2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { SimulationParams } from '@/types'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { Button } from '@/components/ui/button'
import { ScenarioPlanDialog } from '@/components/plans/ScenarioPlanDialog'
import { useScenarioPlan } from '@/components/plans/useScenarioPlan'

interface Props {
  selected: number
  planned: number
  earliest: number | null
  meetsGoal: boolean
  unavailable?: string
  onSelect: (age: number) => void
  onShowTable: (age: number) => void
  onApply: (age: number) => void
}

export function AgeActions({
  selected,
  planned,
  earliest,
  meetsGoal,
  unavailable,
  onSelect,
  onShowTable,
  onApply,
}: Props) {
  const t = useTranslations('workspace.agePlanner')
  const { activePlan, sourceName, atPlanLimit, limitMessage, saveScenario } = useScenarioPlan()
  const trigger = useRef<HTMLButtonElement>(null)
  const [proposal, setProposal] = useState<SimulationParams>()
  const canSave = !unavailable && selected !== planned
  const blocked = canSave && atPlanLimit

  function preview() {
    // The test replaces the budget and rule and can also omit income or
    // change the horizon. Only the inspected age belongs in the new plan.
    setProposal({ ...useSimulationStore.getState().params, retirementAge: selected })
  }

  return (
    <>
      <div className="age-compare-actions">
        <div className="age-view-links">
          {earliest !== null && (
            <button
              type="button"
              className="ws-text-link"
              data-testid="age-jump-earliest"
              aria-disabled={selected === earliest}
              onClick={() => onSelect(earliest)}
            >
              {t('explore.earliest', { age: earliest })}
            </button>
          )}
          <button
            type="button"
            className="ws-text-link"
            data-testid="age-to-table"
            onClick={() => onShowTable(selected)}
          >
            <Table2 aria-hidden="true" size={16} />
            {t('explore.table')}
          </button>
        </div>
        {!unavailable && (
          <div className="age-plan-actions">
            {canSave && (
              <Button
                ref={trigger}
                type="button"
                variant="outline"
                data-testid="age-save-variant"
                disabled={atPlanLimit}
                aria-describedby={blocked ? 'age-plan-limit' : undefined}
                onClick={preview}
              >
                <CopyPlus size={16} aria-hidden="true" />
                {t('explore.variant')}
              </Button>
            )}
            <Button
              type="button"
              variant={meetsGoal ? 'default' : 'outline'}
              data-testid={
                selected === earliest ? 'age-planner-apply-earliest' : 'age-use-selection'
              }
              aria-disabled={selected === planned}
              onClick={() => onApply(selected)}
            >
              {t(selected === planned ? 'chosen' : 'applyEarliest', { age: selected })}
              {selected !== planned && <ArrowRight size={16} aria-hidden="true" />}
            </Button>
          </div>
        )}
      </div>
      {unavailable && <p className="ws-withdrawal-muted">{unavailable}</p>}
      {blocked && (
        <p className="ws-withdrawal-muted" id="age-plan-limit">
          {limitMessage}
        </p>
      )}
      <ScenarioPlanDialog
        open={Boolean(proposal)}
        onOpenChange={(open) => {
          if (!open) setProposal(undefined)
        }}
        sourceName={sourceName}
        suggestedName={t('explore.suggested', { age: proposal?.retirementAge ?? selected })}
        note={t('explore.testOnly', { age: proposal?.retirementAge ?? selected })}
        saved={activePlan?.params}
        proposal={proposal}
        onConfirm={(name) => proposal && saveScenario(name, proposal, trigger.current)}
        returnFocusRef={trigger}
        blockedReason={atPlanLimit ? limitMessage : undefined}
      />
    </>
  )
}
