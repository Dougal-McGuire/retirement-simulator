'use client'

import { useContext, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { ArrowDownRight, ArrowUpRight, Edit2, Landmark, Plus, Trash2 } from 'lucide-react'
import type { CashFlow, CashFlowKind, CashFlowFrequency } from '@/types'
import { Button } from '@/components/ui/button'
import { CashFlowTimeline } from './CashFlowTimeline'
import { buildBudgetTimeline } from './budgetTimeline'
import { showActionToast } from '@/components/ui/action-toast'
import { CashFlowForm } from './CashFlowForm'
import { FlowGuardContext, leaveFlowEditor, type FlowEditorGuard } from './flowEditorGuard'
import { focusBudgetControl, focusBudgetControlNow } from './focusBudgetControl'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { FlowAmountEditor } from './FlowAmountEditor'
import { FlowOffTag, FlowSwitch } from './FlowSwitch'
import { createFlowId, removeFlow, toggleFlow } from '@/lib/plans/flowOps'
import { flowWindowLabel, monthFormatter, oneOffCreditLabel } from '@/lib/plans/flowWindow'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import {
  buildCashFlowSeries,
  currentBaseYear,
  isCashFlowEnabled,
  pensionWorthAtAge,
  STATUTORY_PENSION_FLOW_ID,
  type PensionContext,
} from '@/lib/simulation/cashFlows'
import { PensionImportButton } from '@/components/pension-import/PensionImportButton'
import { mergeImported, type ImportPlan } from '@/lib/pensionImport/proposal'
import { cn } from '@/lib/utils'
import { useMoney } from '@/lib/hooks/useMoney'
import './budget.css'

/**
 * One editor for every money movement in a plan.
 *
 * Groceries, a roof repair in 2031 and eight years of rent are the same kind of
 * thing to the engine, and separating them into "expenses" and "one-time
 * incomes" made the two things it could not express — an age window and an
 * income that is not a windfall — impossible to state at all. So there is one
 * list, one form, and a timeline strip that makes the windows legible at a
 * glance: without it a plan is a stack of numbers with invisible start dates.
 */

export interface CashFlowTemplate {
  key: string
  kind: CashFlowKind
  name: string
  amount: number
  frequency: CashFlowFrequency
  /** Resolved against the plan's ages by the caller. */
  startAge?: number
  endAge?: number
  note?: string
}

interface CashFlowListProps {
  flows: CashFlow[]
  currentAge: number
  retirementAge: number
  /** Where a pension without its own start age begins. */
  legalRetirementAge: number
  endAge: number
  /** The plan's tax defaults: taxable share, income-tax rate, household, base year. */
  tax: PensionContext
  templates?: CashFlowTemplate[]
  onChange: (flows: CashFlow[]) => void
  onInspectYear?: (age: number) => void
  /** One request from the workspace to focus a control, possibly filtered out. */
  reveal?: { seq: number; fieldId?: string }
}

export function CashFlowList({
  flows,
  currentAge,
  retirementAge,
  legalRetirementAge,
  endAge,
  tax,
  templates,
  onChange,
  onInspectYear,
  reveal: request,
}: CashFlowListProps) {
  const t = useTranslations('setup.cashFlows')
  const tColumn = useTranslations('workspace.column.flows')
  const tUnits = useTranslations('workspace.units')
  const tImport = useTranslations('pensionImport')
  const format = useFormatter()
  const locale = useLocale()
  const [editor, setEditor] = useState<{
    id?: string
    kind: CashFlowKind
    field: string
    returnId?: string
  } | null>(null)
  const editingId = editor?.id
  const composerOpen = editor !== null && !editingId
  const guard = useRef<FlowEditorGuard['current']>(null)
  const outside = useContext(FlowGuardContext)
  // Navigation within the list chooses its own next editor. A decision
  // outside the list (review, collapse, next setup step) closes the form.
  useImperativeHandle(
    outside,
    () => ({
      pendingItem: () => guard.current?.pendingItem() ?? null,
      leave: (proceed, reason) =>
        leaveFlowEditor(
          guard,
          () => {
            setEditor(null)
            proceed()
          },
          reason
        ),
      commit: (restoreFocus) => guard.current?.commit(restoreFocus) ?? null,
    }),
    []
  )
  const opener = 'cashflow-add-open'
  const editId = (id: string) => `cashflow-edit-${id}`
  const switchId = (id: string) => `cashflow-switch-${id}`
  const priceId = (id: string) => `cashflow-price-${id}`
  const [nextKind, setNextKind] = useState<CashFlowKind>('expense')

  function openForm(flow?: CashFlow, field = 'name', returnId?: string) {
    setEditor({ id: flow?.id, kind: flow?.kind ?? nextKind, field, returnId })
  }

  // Focus on mount, before the next keystroke. A deferred callback could
  // steal focus from the amount after the reader had already moved there.
  useLayoutEffect(() => {
    if (editor) focusBudgetControlNow(`cashflow-${editor.field}-${editor.id ?? 'new'}`)
  }, [editor])

  function timelineOrigin() {
    // The timeline can be closed while editing. In that case the table
    // remains the visible way back to this entry.
    const origin = editor?.returnId
    return origin && document.getElementById(origin)?.closest('details[open]') ? origin : null
  }

  function cancel() {
    const origin = timelineOrigin()
    if (editor?.returnId && !origin) reveal(editor.kind)
    setEditor(null)
    focusBudgetControl(origin ?? (editingId ? editId(editingId) : opener))
  }

  function toggleComposer() {
    leaveFlowEditor(guard, () => (composerOpen ? cancel() : openForm()))
  }

  function save(item: CashFlow, restoreFocus: boolean) {
    if (!editingId) setNextKind(item.kind)
    onChange(
      editingId
        ? safeFlows.map((flow) => (flow.id === item.id ? item : flow))
        : [...safeFlows, item]
    )
    const origin = timelineOrigin()
    if (!origin) reveal(item.kind)
    setEditor(null)
    if (restoreFocus)
      focusBudgetControl(origin ?? (editingId ? editId(item.id) : switchId(item.id)), true)
  }

  const form = (flow?: CashFlow) =>
    editor && (
      <CashFlowForm
        key={flow?.id ?? 'new'}
        flow={flow}
        name={flow && displayName(flow)}
        kind={editor.kind}
        currentAge={currentAge}
        retirementAge={retirementAge}
        endAge={endAge}
        tax={taxContext}
        healthCost={healthCost}
        guard={guard}
        onSave={save}
        onCancel={cancel}
      />
    )

  const safeFlows = Array.isArray(flows) ? flows : []
  const taxContext = useMemo<PensionContext>(
    () => ({ ...tax, legalRetirementAge }),
    [tax, legalRetirementAge]
  )

  // What each taxed flow pays in its first year — the same arithmetic the
  // engine runs, so the row shows the number the projection uses.
  const taxByFlow = useMemo(
    () => buildCashFlowSeries(safeFlows, currentAge, endAge, taxContext).taxByFlow,
    [safeFlows, currentAge, endAge, taxContext]
  )

  const formatMonth = monthFormatter(format)

  const formatCurrency = useMoney().full

  /** Seeded flows follow the UI language; user-named ones render verbatim. */
  const displayName = (flow: CashFlow) => cashFlowDisplayName(flow, (key) => t(`defaults.${key}`))

  /** The expense a pension's contributions could be counted twice with. */
  const health = safeFlows.find(
    (flow) => flow.kind === 'expense' && flow.nameKey === 'health' && isCashFlowEnabled(flow)
  )
  const healthCost = health && {
    name: displayName(health),
    amount: tUnits(health.frequency, { amount: formatCurrency(health.amount) }),
  }

  // Templates already in the list would only create duplicates.
  const availableTemplates = useMemo(() => {
    const present = new Set(
      safeFlows.map((flow) =>
        cashFlowDisplayName(flow, (key) => t(`defaults.${key}`))
          .trim()
          .toLowerCase()
      )
    )
    // A plan with its own health-insurance item needs no second one.
    const insured = safeFlows.some((flow) => flow.nameKey === 'health')
    return (templates ?? []).filter(
      (template) =>
        !present.has(template.name.trim().toLowerCase()) &&
        !(insured && template.key === 'healthBridge')
    )
  }, [safeFlows, templates, t])

  /**
   * Money in, then money out. Pensions are income like any other; the table
   * and the timeline both keep this order so a plan reads top to bottom.
   */
  const groupedFlows = useMemo(
    () =>
      (
        [
          { key: 'income', flows: safeFlows.filter((flow) => flow.kind !== 'expense') },
          { key: 'expense', flows: safeFlows.filter((flow) => flow.kind === 'expense') },
        ] as const
      ).filter((group) => group.flows.length > 0),
    [safeFlows]
  )
  const orderedFlows = useMemo(() => groupedFlows.flatMap((group) => group.flows), [groupedFlows])

  const [kindFilter, setKindFilter] = useState<'all' | CashFlowKind>('all')
  // Only uncover the target on a new jump. The reader can immediately
  // choose another filter, even if the same item stays selected.
  const [revealed, setRevealed] = useState<number>()
  if (request?.seq !== revealed) {
    setRevealed(request?.seq)
    const field = request?.fieldId
    if (field?.startsWith('cashflow-start-')) {
      // The time panel jumps directly to the pension's own date. An
      // already open form for this item keeps all of its local edits.
      const target = safeFlows.find(
        (flow) => flow.kind === 'pension' && field === `cashflow-start-${flow.id}`
      )
      if (target && editingId !== target.id) openForm(target, 'start')
    }
    if (field && kindFilter !== 'all') {
      const target = safeFlows.find((flow) =>
        [
          editId(flow.id),
          switchId(flow.id),
          priceId(flow.id),
          `cashflow-start-${flow.id}`,
        ].includes(field)
      )
      if (target && target.kind !== kindFilter) setKindFilter('all')
    }
  }
  const kindCounts = useMemo(() => {
    const counts = { expense: 0, income: 0, pension: 0 }
    for (const flow of safeFlows) counts[flow.kind] += 1
    return counts
  }, [safeFlows])
  const presentKinds = useMemo(
    () => (['expense', 'income', 'pension'] as const).filter((kind) => kindCounts[kind] > 0),
    [kindCounts]
  )
  const canFilter = safeFlows.length >= 6 && presentKinds.length >= 2
  const effectiveKindFilter: 'all' | CashFlowKind =
    canFilter && kindFilter !== 'all' && kindCounts[kindFilter] ? kindFilter : 'all'
  const filteredGroups = useMemo(() => {
    if (effectiveKindFilter === 'all') return groupedFlows
    return groupedFlows
      .map((group) => ({
        ...group,
        flows: group.flows.filter(
          (flow) => flow.kind === effectiveKindFilter || flow.id === editingId
        ),
      }))
      .filter((group) => group.flows.length > 0)
  }, [groupedFlows, effectiveKindFilter, editingId])

  // A switched-off flow stays in the list but in no total.
  const switchedOffCount = useMemo(
    () => safeFlows.filter((flow) => !isCashFlowEnabled(flow)).length,
    [safeFlows]
  )
  const timeline = useMemo(
    () =>
      buildBudgetTimeline(orderedFlows, {
        currentAge,
        retirementAge,
        legalRetirementAge,
        endAge,
        oneOffIncomeTiming: tax.oneOffIncomeTiming,
      }),
    [orderedFlows, currentAge, retirementAge, legalRetirementAge, endAge, tax.oneOffIncomeTiming]
  )

  function reveal(kind: CashFlowKind) {
    if (kindFilter !== 'all' && kindFilter !== kind) setKindFilter('all')
  }

  function handleToggle(id: string) {
    onChange(toggleFlow(safeFlows, id))
  }

  // Toast actions outlive this render. Undo just the named entry in the
  // latest draft, even if another row has changed or the panel was closed.
  function undoItem(type: 'template' | 'remove', item: CashFlow) {
    const plan = useSimulationStore.getState().activePlanId
    const index = safeFlows.findIndex((flow) => flow.id === item.id)
    const name = displayName(item)
    showActionToast({
      testId: `cashflow-${type}-toast`,
      message: type === 'template' ? t('templates.added', { name }) : t('editor.removed', { name }),
      undo: {
        label: t('templates.undo'),
        testId: `cashflow-${type}-undo`,
        run: () => {
          const state = useSimulationStore.getState()
          if (state.activePlanId !== plan) return
          const latest = state.params.cashFlows ?? []
          const present = latest.some((entry) => entry.id === item.id)
          if (type === 'template') {
            if (!present) return
            setEditor((open) => (open?.id === item.id ? null : open))
            onChange(removeFlow(latest, item.id))
            focusBudgetControl(opener)
          } else {
            if (present) return
            const restored = [...latest]
            restored.splice(index, 0, item)
            onChange(restored)
            setKindFilter('all')
            focusBudgetControl(switchId(item.id), true)
          }
        },
      },
    })
  }

  /** A template's suggested ages are only a starting point. Open those
   * fields immediately so the values can be reviewed and changed. */
  function addTemplate(template: CashFlowTemplate) {
    const { key: _key, ...values } = template
    const flow: CashFlow = {
      ...values,
      id: createFlowId(),
      // A survivor's or partner's statutory pension is adjusted every year;
      // company and private pensions are mostly a fixed payment.
      ...(template.kind === 'pension'
        ? { inflationLinked: template.key === 'partnerPension' }
        : {}),
    }
    // A previous draft may just have been accepted in the leave dialog.
    const current = useSimulationStore.getState().params.cashFlows ?? []
    onChange([...current, flow])
    reveal(flow.kind)
    openForm(flow, 'start')
    undoItem('template', flow)
  }

  const importPlan = useMemo<ImportPlan>(
    () => ({
      currentAge,
      retirementAge,
      endAge,
      baseYear: tax.baseYear ?? currentBaseYear(),
      inflation: tax.expectedInflation ?? 0,
      flows: safeFlows,
    }),
    [currentAge, retirementAge, endAge, tax.baseYear, tax.expectedInflation, safeFlows]
  )

  /** Adds what was read from pension papers. One undo takes all of it back. */
  function importPensions(imported: CashFlow[]) {
    const { activePlanId: plan, params } = useSimulationStore.getState()
    const before = params.cashFlows ?? []
    onChange(mergeImported(before, imported))
    setKindFilter('all')
    showActionToast({
      testId: 'pension-import-toast',
      message: tImport('added', { count: imported.length }),
      undo: {
        label: t('templates.undo'),
        testId: 'pension-import-undo',
        run: () => {
          const state = useSimulationStore.getState()
          if (state.activePlanId !== plan) return
          const ids = new Set(imported.map((flow) => flow.id))
          const replaced = new Map(
            before.filter((flow) => ids.has(flow.id)).map((flow) => [flow.id, flow])
          )
          setEditor((open) => (open?.id && ids.has(open.id) ? null : open))
          onChange(
            (state.params.cashFlows ?? []).flatMap((flow) =>
              ids.has(flow.id) ? (replaced.get(flow.id) ?? []) : flow
            )
          )
        },
      },
    })
  }

  const handleRemove = (item: CashFlow) => {
    const rows = filteredGroups.flatMap((group) => group.flows)
    const index = rows.findIndex((flow) => flow.id === item.id)
    const next = rows[index + 1] ?? rows[index - 1]
    onChange(removeFlow(safeFlows, item.id))
    undoItem('remove', item)
    focusBudgetControl(next && next.id !== editingId ? editId(next.id) : opener)
  }

  const frequencyLabel = (frequency: CashFlowFrequency) => t(`frequency.${frequency}`)

  /** In the column every amount carries its time base: "+5.000 €/Mon.". */
  const signedAmount = (flow: CashFlow) => {
    const amount = formatCurrency(flow.amount)
    return `${flow.kind === 'expense' ? '−' : '+'}${tUnits(flow.frequency, { amount })}`
  }

  // The wide table gives the amount its own column. Both layouts support
  // editing it directly and keep the period and tax settings intact.
  const rowAmount = (flow: CashFlow) => (
    <FlowAmountEditor
      id={priceId(flow.id)}
      name={displayName(flow)}
      amount={flow.amount}
      formatted={signedAmount(flow)}
      frequency={frequencyLabel(flow.frequency)}
      onCommit={(amount) =>
        onChange(safeFlows.map((entry) => (entry.id === flow.id ? { ...entry, amount } : entry)))
      }
    />
  )

  const creditLabel = (age: number) =>
    oneOffCreditLabel(age, currentAge, endAge, tax.oneOffIncomeTiming, t)

  const windowLabel = (flow: CashFlow) =>
    flowWindowLabel(flow, { currentAge, legalRetirementAge }, t, { formatMonth })

  const filterBar = canFilter && (
    <div
      className="flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label={t('filter.label')}
      data-testid="cashflow-filter"
    >
      <button
        type="button"
        aria-pressed={effectiveKindFilter === 'all'}
        data-testid="cashflow-filter-all"
        onClick={() => setKindFilter('all')}
        className={cn(
          'rounded-sm inline-flex min-h-9 items-center gap-1 border px-2.5 py-1 text-xs font-semibold transition-colors',
          effectiveKindFilter === 'all'
            ? 'border-accent bg-muted text-ink'
            : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-ink'
        )}
      >
        {t('filter.all', { count: safeFlows.length })}
      </button>
      {presentKinds.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={effectiveKindFilter === kind}
          data-testid={`cashflow-filter-${kind}`}
          onClick={() => setKindFilter(kind)}
          className={cn(
            'rounded-sm inline-flex min-h-9 items-center gap-1 border px-2.5 py-1 text-xs font-semibold transition-colors',
            effectiveKindFilter === kind
              ? 'border-accent bg-muted text-ink'
              : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-ink'
          )}
        >
          {t(`filter.${kind}`, { count: kindCounts[kind] })}
        </button>
      ))}
    </div>
  )

  // A single amount button moves with the row on resize. Its editor and
  // focus survive rotating a tablet while the amount is being changed.
  function rowDetails(flow: CashFlow) {
    const tax = taxByFlow.get(flow.id)
    const details = []
    if (flow.inflationLinked === false)
      details.push(t(flow.kind === 'pension' ? 'pension.fixedTag' : 'fields.nominalTag'))
    if (flow.frequency !== 'once' && flow.growthRate)
      details.push(format.number(flow.growthRate, { style: 'percent', maximumFractionDigits: 5 }))
    if (flow.kind === 'pension' && flow.insuranceRate)
      details.push(
        t('fields.insuranceTag', {
          rate: format.number(flow.insuranceRate, { style: 'percent', maximumFractionDigits: 2 }),
        })
      )
    if (flow.kind === 'pension' && flow.startOptions)
      details.push(
        t('pension.selectable', {
          from: flow.startOptions[0].age,
          to: flow.startOptions[flow.startOptions.length - 1].age,
        })
      )
    if (tax && flow.kind === 'income') {
      details.push(
        t('fields.taxTag', {
          tax: formatCurrency(Math.round(tax.tax)),
          net: formatCurrency(Math.round(tax.net)),
        })
      )
    }
    if (isCashFlowEnabled(flow) && flow.kind === 'income' && flow.frequency === 'once') {
      details.push(creditLabel(flow.startAge ?? currentAge))
    }
    return details
  }

  /** A fixed pension quietly loses value for decades. Name the amount it
   * comes down to, and offer the reading the statutory pension needs. */
  function pensionLoss(flow: CashFlow) {
    if (flow.kind !== 'pension' || flow.inflationLinked === true || flow.amount <= 0) return null
    const last = Math.min(endAge, flow.endAge ?? endAge)
    if (last < Math.max(currentAge, flow.startAge ?? legalRetirementAge)) return null
    const { real } = pensionWorthAtAge(flow, last, { ...taxContext, currentAge })
    if (Math.round(real) >= flow.amount) return null
    return (
      <span className="budget-worth" data-testid={`cashflow-worth-${flow.id}`}>
        <span>
          {t('pension.loses', {
            age: last,
            amount: tUnits(flow.frequency, { amount: formatCurrency(real) }),
          })}
        </span>
        {flow.id === STATUTORY_PENSION_FLOW_ID && (
          <button
            type="button"
            data-testid="pension-use-today"
            onClick={() =>
              leaveFlowEditor(guard, () => {
                onChange(
                  safeFlows.map((entry) =>
                    entry.id === flow.id ? { ...entry, inflationLinked: true } : entry
                  )
                )
                focusBudgetControl(priceId(flow.id), true)
              })
            }
          >
            {t('pension.useToday')}
          </button>
        )}
      </span>
    )
  }

  const table = safeFlows.length > 0 && (
    <table className="budget-table" aria-label={t('listTitle')}>
      <thead>
        <tr>
          <th className="budget-toggle" scope="col">
            <span className="sr-only">{t('switch.label')}</span>
          </th>
          <th scope="col">
            <div className="budget-item">
              <span>{t('table.item')}</span>
              <span className="budget-period-cell">{t('table.period')}</span>
              <span className="budget-price">{t('table.amount')}</span>
            </div>
          </th>
          <th scope="col" className="budget-buttons">
            <span>{t('table.actions')}</span>
          </th>
        </tr>
      </thead>
      {filteredGroups.map((group) => {
        const groupOff = group.flows.filter((flow) => !isCashFlowEnabled(flow)).length
        return (
          <tbody key={group.key}>
            <tr className="budget-group" data-testid={`cashflow-group-${group.key}`}>
              <th colSpan={3} scope="rowgroup">
                {t(`table.groups.${group.key}`, { count: group.flows.length - groupOff })}
                {groupOff > 0 && ` · ${t('table.switchedOff', { count: groupOff })}`}
              </th>
            </tr>
            {group.flows.map((flow) => {
              if (editingId === flow.id)
                return (
                  <tr key={flow.id}>
                    <td colSpan={3} className="budget-edit">
                      {form(flow)}
                    </td>
                  </tr>
                )
              const on = isCashFlowEnabled(flow)
              const name = displayName(flow)
              const Icon =
                flow.kind === 'pension'
                  ? Landmark
                  : flow.kind === 'income'
                    ? ArrowUpRight
                    : ArrowDownRight
              const details = rowDetails(flow)
              return (
                <tr
                  key={flow.id}
                  data-field-wrapper
                  data-kind={flow.kind}
                  data-testid={`cashflow-row-${flow.id}`}
                  data-enabled={on}
                >
                  <td className="budget-toggle">
                    <FlowSwitch
                      id={switchId(flow.id)}
                      name={name}
                      on={on}
                      onToggle={() => handleToggle(flow.id)}
                    />
                  </td>
                  <td>
                    <div className="budget-item">
                      <span className="budget-name">
                        <Icon size={15} aria-hidden="true" />
                        <span data-testid={`cashflow-name-${flow.id}`}>
                          <span className="sr-only">{t(`kind.${flow.kind}`)} </span>
                          {name}
                          {!on && <FlowOffTag testId={`cashflow-off-${flow.id}`} />}
                        </span>
                      </span>
                      <span className="budget-period-cell">{windowLabel(flow)}</span>
                      <span className="budget-price">{rowAmount(flow)}</span>
                      <span className="budget-details">
                        <span className="budget-compact-period">{windowLabel(flow)}</span>
                        <span className="budget-frequency">{frequencyLabel(flow.frequency)}</span>
                        {details.length > 0 && ` · ${details.join(' · ')}`}
                      </span>
                      {pensionLoss(flow)}
                      {flow.note && (
                        <span
                          className="budget-note"
                          title={flow.note}
                          data-testid={`cashflow-note-${flow.id}`}
                        >
                          {flow.note}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="budget-buttons">
                    <div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-row-action="edit"
                        id={editId(flow.id)}
                        aria-label={`${t('actions.edit')}: ${name}`}
                        onClick={() => leaveFlowEditor(guard, () => openForm(flow))}
                      >
                        <Edit2 size={16} aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-row-action="remove"
                        aria-label={`${t('actions.remove')}: ${name}`}
                        onClick={() => handleRemove(flow)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        )
      })}
    </table>
  )

  const templatePicker = availableTemplates.length > 0 && (
    <div className="space-y-2">
      <p className="text-xs font-semibold   text-muted-foreground">{t('templates.label')}</p>
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
        {availableTemplates.map((template) => (
          <button
            key={template.key}
            type="button"
            onClick={() => leaveFlowEditor(guard, () => addTemplate(template))}
            className="rounded-sm border border-dashed border-border bg-card/50 px-3 py-2 text-left text-xs font-semibold   text-ink transition-colors hover:-translate-x-[1px] hover:-translate-y-[1px] hover:bg-amber/15 hover:shadow-sm"
          >
            <span className="flex items-center gap-1.5">
              {template.kind === 'pension' ? (
                <Landmark className="h-3 w-3 text-accent" aria-hidden="true" />
              ) : template.kind === 'income' ? (
                <ArrowUpRight className="h-3 w-3 text-ok" aria-hidden="true" />
              ) : (
                <ArrowDownRight className="h-3 w-3 text-viz-orange" aria-hidden="true" />
              )}
              {template.name}
            </span>
            <span className="mt-1 block text-xs font-medium normal-case text-muted-foreground">
              {formatCurrency(template.amount)} · {frequencyLabel(template.frequency)}
            </span>
          </button>
        ))}
      </div>
    </div>
  )

  const emptyHint = safeFlows.length === 0 && (
    <div className="mb-4 flex items-start gap-3 border-b border-dashed border-border pb-3">
      <span className="rounded-sm border border-border bg-amber p-1.5 shadow-sm">
        <Plus className="h-4 w-4 text-ink" strokeWidth={3} aria-hidden="true" />
      </span>
      <div>
        <p className="text-xs font-semibold   text-ink">{t('empty.title')}</p>
        <p className="text-xs font-semibold   text-muted-foreground">{t('empty.hint')}</p>
      </div>
    </div>
  )

  return (
    <div className="@container budget" data-testid="cashflow-list" lang={locale}>
      <div className="ws-flows-top">
        <button
          type="button"
          className="ws-flows-add"
          data-testid="cashflow-add-open"
          id={opener}
          aria-expanded={composerOpen}
          aria-controls={composerOpen ? 'cashflow-composer' : undefined}
          onClick={toggleComposer}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {tColumn('add')}
        </button>
        <PensionImportButton
          plan={importPlan}
          onOpen={(proceed) =>
            leaveFlowEditor(guard, () => {
              setEditor(null)
              proceed()
            })
          }
          onImport={importPensions}
        />
        <span className="ws-flows-count" data-testid="cashflow-count">
          {tColumn('count', { count: safeFlows.length })}
          {safeFlows.length > 0 &&
            ` · ${switchedOffCount > 0 ? tColumn('off', { count: switchedOffCount }) : tColumn('allOn')}`}
        </span>
      </div>
      {emptyHint}
      {composerOpen && (
        <div id="cashflow-composer" className="ws-flows-composer" data-testid="cashflow-composer">
          {form()}
          {templatePicker}
        </div>
      )}
      {safeFlows.length > 0 && (
        <CashFlowTimeline
          timeline={timeline}
          retirementAge={retirementAge}
          displayName={displayName}
          onEdit={(flow, returnId) => {
            if (editingId === flow.id) {
              focusBudgetControl(`cashflow-name-${flow.id}`)
              return
            }
            leaveFlowEditor(guard, () => openForm(flow, 'name', returnId))
          }}
          onInspect={
            onInspectYear &&
            ((age) =>
              leaveFlowEditor(guard, () => {
                setEditor(null)
                onInspectYear(age)
              }))
          }
        />
      )}
      {filterBar}
      {table}
      {switchedOffCount > 0 && (
        <p
          className="text-xs font-semibold text-muted-foreground"
          data-testid="cashflow-switched-off-summary"
        >
          {t('summary.switchedOff', { count: switchedOffCount })}
        </p>
      )}
    </div>
  )
}
