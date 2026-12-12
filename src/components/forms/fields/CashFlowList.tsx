'use client'

import { Fragment, useContext, useMemo, useRef, useState } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { ArrowDownRight, ArrowUpRight, Edit2, Landmark, Plus, Trash2 } from 'lucide-react'
import type { CashFlow, CashFlowKind, CashFlowFrequency } from '@/types'
import { Button } from '@/components/ui/button'
import { InfoTip } from '@/components/ui/info-tip'
import { showActionToast } from '@/components/ui/action-toast'
import { CashFlowForm } from './CashFlowForm'
import { FlowGuardContext, leaveFlowEditor, type FlowEditorGuard } from './flowEditorGuard'
import { focusBudgetControl } from './focusBudgetControl'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { FlowAmountEditor } from './FlowAmountEditor'
import { FlowOffTag, FlowSwitch } from './FlowSwitch'
import { createFlowId, removeFlow, toggleFlow } from '@/lib/plans/flowOps'
import { flowWindowLabel, monthFormatter, oneOffCreditLabel } from '@/lib/plans/flowWindow'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import {
  buildCashFlowSeries,
  isCashFlowEnabled,
  type PensionContext,
} from '@/lib/simulation/cashFlows'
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
}: CashFlowListProps) {
  const t = useTranslations('setup.cashFlows')
  const tColumn = useTranslations('workspace.column.flows')
  const tUnits = useTranslations('workspace.units')
  const format = useFormatter()
  // The document is `lang="en"` for every locale; names hyphenate by their own.
  const locale = useLocale()
  const [editor, setEditor] = useState<{ id?: string; kind: CashFlowKind } | null>(null)
  const editingId = editor?.id
  const composerOpen = editor !== null && !editingId
  const localGuard = useRef<FlowEditorGuard['current']>(null)
  const guard = useContext(FlowGuardContext) ?? localGuard
  const opener = 'cashflow-add-open'
  const editId = (id: string) => `cashflow-edit-${id}`
  const switchId = (id: string) => `cashflow-switch-${id}`
  const [nextKind, setNextKind] = useState<CashFlowKind>('expense')

  function openForm(flow?: CashFlow, field = 'name') {
    setEditor({ id: flow?.id, kind: flow?.kind ?? nextKind })
    focusBudgetControl(`cashflow-${field}-${flow?.id ?? 'new'}`)
  }

  function cancel() {
    setEditor(null)
    focusBudgetControl(editingId ? editId(editingId) : opener)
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
    reveal(item.kind)
    setEditor(null)
    if (restoreFocus) focusBudgetControl(editingId ? editId(item.id) : switchId(item.id), true)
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
        guard={guard}
        onSave={save}
        onCancel={cancel}
      />
    )

  const safeFlows = Array.isArray(flows) ? flows : []
  const horizon = Math.max(1, endAge - currentAge)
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

  // Templates already in the list would only create duplicates.
  const availableTemplates = useMemo(() => {
    const present = new Set(
      safeFlows.map((flow) =>
        cashFlowDisplayName(flow, (key) => t(`defaults.${key}`))
          .trim()
          .toLowerCase()
      )
    )
    return (templates ?? []).filter((template) => !present.has(template.name.trim().toLowerCase()))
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
  const totals = useMemo(() => {
    let income = 0
    let expense = 0
    let pension = 0
    for (const flow of safeFlows) {
      if (!isCashFlowEnabled(flow)) continue
      const perYear =
        flow.frequency === 'monthly'
          ? flow.amount * 12
          : flow.frequency === 'annual'
            ? flow.amount
            : 0
      if (flow.kind === 'pension') pension += perYear
      else if (flow.kind === 'income') income += perYear
      else expense += perYear
    }
    return { income, expense, pension }
  }, [safeFlows])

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
      ...(template.kind === 'pension' ? { inflationLinked: false } : {}),
    }
    // A previous draft may just have been accepted in the leave dialog.
    const current = useSimulationStore.getState().params.cashFlows ?? []
    onChange([...current, flow])
    reveal(flow.kind)
    openForm(flow, 'start')
    undoItem('template', flow)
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

  /** Left offset / width of a flow's bar as a share of the plan horizon. */
  const barGeometry = (flow: CashFlow) => {
    const start = Math.min(
      endAge,
      Math.max(
        currentAge,
        flow.startAge ?? (flow.kind === 'pension' ? legalRetirementAge : currentAge)
      )
    )
    const stop =
      flow.frequency === 'once' ? start : Math.min(endAge, Math.max(start, flow.endAge ?? endAge))
    const left = ((start - currentAge) / horizon) * 100
    const width = Math.max(((stop - start) / horizon) * 100, 1.5)
    return { left: `${left}%`, width: `${Math.min(100 - left, width)}%` }
  }

  // Timeline: the only place a plan's windows are visible at a glance.
  const timeline = safeFlows.length > 0 && (
    <div
      className="rounded-sm space-y-2 border border-border bg-card p-3 shadow-sm"
      data-testid="cashflow-timeline"
    >
      <div className="flex items-center justify-between text-xs font-semibold   text-muted-foreground">
        <span>{t('timeline.title')}</span>
        <span className="tabular-nums">
          {currentAge} – {endAge}
        </span>
      </div>
      {/* One grid for all rows, so every bar starts at the same x: the
                name column is as wide as the longest name, up to half the
                strip. A longer name wraps onto a second line; only a third
                is clipped (the full name is in its title). */}
      <div
        className="grid items-center gap-x-3 gap-y-1"
        style={{ gridTemplateColumns: 'fit-content(min(50%, 18rem)) minmax(0, 1fr)' }}
      >
        {orderedFlows.map((flow) => {
          const geometry = barGeometry(flow)
          const on = isCashFlowEnabled(flow)
          return (
            <Fragment key={flow.id}>
              <span
                className={cn(
                  'line-clamp-2 min-w-0 text-xs font-medium leading-4 [overflow-wrap:break-word]',
                  on ? 'text-ink' : 'text-muted-foreground'
                )}
                title={
                  on ? displayName(flow) : t('switch.offTimeline', { name: displayName(flow) })
                }
                data-flow-name
              >
                {displayName(flow)}
              </span>
              <span className="rounded-sm relative h-3 border border-ink/20 bg-muted/40">
                {/* Switched off: the same window, hatched grey — still
                          planned, not counted. */}
                <span
                  className={cn(
                    'absolute inset-y-0 border-y-2',
                    on
                      ? cn(
                          'border-border',
                          flow.kind === 'pension'
                            ? 'bg-accent'
                            : flow.kind === 'income'
                              ? 'bg-ok'
                              : 'bg-viz-orange'
                        )
                      : 'border-dashed border-ink/40 bg-muted',
                    flow.frequency === 'once' && 'border-x-2'
                  )}
                  style={
                    on
                      ? geometry
                      : {
                          ...geometry,
                          backgroundImage:
                            'repeating-linear-gradient(135deg, rgb(var(--ink-rgb) / 0.35) 0 2px, transparent 2px 6px)',
                        }
                  }
                  data-flow-off={on ? undefined : 'true'}
                  title={`${on ? displayName(flow) : t('switch.offTimeline', { name: displayName(flow) })} · ${windowLabel(flow)}`}
                />
              </span>
            </Fragment>
          )
        })}
        {/* Retirement marker, so a window reads against the plan's phases. */}
        <span aria-hidden="true" />
        <div className="relative h-4">
          <span
            className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-xs font-semibold text-accent"
            style={{
              left: `${((Math.min(endAge, Math.max(currentAge, retirementAge)) - currentAge) / horizon) * 100}%`,
            }}
          >
            {t('timeline.retirement', { age: retirementAge })}
          </span>
        </div>
      </div>
    </div>
  )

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
    if (flow.inflationLinked === false) details.push(t('fields.nominalTag'))
    if (flow.growthRate)
      details.push(format.number(flow.growthRate, { style: 'percent', maximumFractionDigits: 2 }))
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

  const totalsList = (
    <>
      {safeFlows.length > 0 && (
        <dl className="space-y-1.5 text-xs font-semibold text-muted-foreground">
          {totals.pension > 0 && (
            <div className="flex justify-between gap-3">
              <dt>{t('summary.pension')}</dt>
              <dd className="tabular-nums text-accent">+{formatCurrency(totals.pension)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt>{t('summary.income')}</dt>
            <dd className="tabular-nums text-ok">+{formatCurrency(totals.income)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="flex items-center gap-1.5">
              {t('summary.expense')}
              <InfoTip content={t('summary.note')} label={t('summary.expense')} side="bottom" />
            </dt>
            <dd className="tabular-nums text-ink">−{formatCurrency(totals.expense)}</dd>
          </div>
        </dl>
      )}
      {switchedOffCount > 0 && (
        <p
          className="mt-1.5 text-xs font-semibold text-muted-foreground"
          data-testid="cashflow-switched-off-summary"
        >
          {t('summary.switchedOff', { count: switchedOffCount })}
        </p>
      )}
    </>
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
      {filterBar}
      {table}
      {timeline && (
        <details className="ws-disclosure">
          <summary>{t('timeline.title')}</summary>
          <div className="ws-disclosure-body">{timeline}</div>
        </details>
      )}
      {totalsList}
    </div>
  )
}
