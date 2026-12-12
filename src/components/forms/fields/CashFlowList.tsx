'use client'

import { Fragment, useMemo, useRef, useState } from 'react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Edit2,
  Landmark,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  type CashFlow,
  CASHFLOW_FREQUENCIES,
  type CashFlowFrequency,
  type CashFlowKind,
  INCOME_TAX_TREATMENTS,
  type IncomeTaxTreatment,
  isCashFlowFrequency,
  isIncomeTaxTreatment,
  isPensionTaxMode,
  PENSION_TAX_MODES,
  type PensionTaxMode,
} from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InfoTip } from '@/components/ui/info-tip'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { showActionToast } from '@/components/ui/action-toast'
import { useGroupedNumber } from './useGroupedNumber'
import { FlowAmountEditor } from './FlowAmountEditor'
import { FlowOffTag, FlowSwitch } from './FlowSwitch'
import { createFlowId, removeFlow, toggleFlow } from '@/lib/plans/flowOps'
import { flowWindowLabel, monthFormatter, oneOffCreditLabel } from '@/lib/plans/flowWindow'
import {
  cashFlowDraftIssues,
  isCompleteMonth,
  joinMonth,
  splitMonth,
  type CashFlowDraftIssue,
} from './cashFlowDraftValidation'
import { focusField } from '@/components/workspace/edit/focusField'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'
import {
  buildCashFlowSeries,
  currentBaseYear,
  isCashFlowEnabled,
  yearForAge,
  type PensionContext,
} from '@/lib/simulation/cashFlows'
import { cn } from '@/lib/utils'
import { useMoney } from '@/lib/hooks/useMoney'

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
  /** Compact mode drops the intro copy (used inside the plan editor card). */
  compact?: boolean
  /**
   * `column`: the list as the control column's group shows it — "+ Posten"
   * at the top opens the form right there (the new row is then scrolled into
   * view and flashed), every amount carries its time base, and the timeline
   * folds into a disclosure. `page` (the setup wizard) keeps the form below
   * the list.
   */
  layout?: 'page' | 'column'
}

interface DraftState {
  kind: CashFlowKind
  name: string
  amount: string
  frequency: CashFlowFrequency
  startAge: string
  endAge: string
  inflationLinked: boolean
  growthRate: string
  /** Pension only: taxable share as a percentage string; blank = plan default. */
  taxablePortion: string
  taxTreatment: IncomeTaxTreatment
  pensionTaxMode: PensionTaxMode
  /** One-off only: "YYYY-MM"; blank = age-based. */
  startDate: string
  note: string
  /**
   * Translation key of a seeded flow, plus the label the form was opened with.
   * A save that leaves the name untouched keeps the key (so the row goes on
   * following the UI language); typing anything else drops it and the user's
   * own text wins in every language from then on.
   */
  nameKey?: string
  nameSeed: string
  /** Canonical stored name behind `nameSeed`, restored when the key survives. */
  storedName: string
}

const emptyDraft = (kind: CashFlowKind = 'expense'): DraftState => ({
  kind,
  name: '',
  amount: '',
  frequency: 'monthly',
  startAge: '',
  endAge: '',
  // A pension is a fixed nominal amount until indexing is switched on.
  inflationLinked: kind !== 'pension',
  growthRate: '',
  taxablePortion: '',
  taxTreatment: 'none',
  pensionTaxMode: 'share',
  startDate: '',
  note: '',
  nameSeed: '',
  storedName: '',
})

const draftFromFlow = (
  flow: CashFlow,
  formatAmount: (value: number) => string,
  displayName: string,
  legalRetirementAge: number
): DraftState => ({
  kind: flow.kind,
  name: displayName,
  amount: formatAmount(flow.amount),
  frequency: flow.frequency,
  startAge:
    flow.startAge === undefined
      ? flow.kind === 'pension'
        ? String(legalRetirementAge)
        : ''
      : String(flow.startAge),
  endAge: flow.endAge === undefined ? '' : String(flow.endAge),
  inflationLinked: flow.inflationLinked !== false,
  growthRate: flow.growthRate ? String(Number((flow.growthRate * 100).toFixed(2))) : '',
  taxablePortion:
    flow.taxablePortion === undefined ? '' : String(Number((flow.taxablePortion * 100).toFixed(1))),
  taxTreatment: flow.taxTreatment ?? 'none',
  pensionTaxMode: flow.pensionTaxMode ?? 'share',
  startDate: flow.startDate ?? '',
  note: flow.note ?? '',
  ...(flow.nameKey !== undefined ? { nameKey: flow.nameKey } : {}),
  nameSeed: displayName,
  storedName: flow.name,
})

const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'] as const

const parseAge = (value: string): number | undefined => {
  const trimmed = value.trim()
  if (trimmed === '') return undefined
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? Math.round(parsed) : undefined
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
  compact = false,
  layout = 'page',
}: CashFlowListProps) {
  const t = useTranslations('setup.cashFlows')
  const tColumn = useTranslations('workspace.column.flows')
  const tUnits = useTranslations('workspace.units')
  const column = layout === 'column'
  const format = useFormatter()
  // The document is `lang="en"` for every locale; names hyphenate by their own.
  const locale = useLocale()
  // One grouped-number field per form: the add form and an open edit row can
  // both be on screen, and a shared caret ref would fight over them.
  const amountField = useGroupedNumber(0)
  const editAmountField = useGroupedNumber(0)

  const [draft, setDraft] = useState<DraftState>(() => emptyDraft())
  const [editDraft, setEditDraft] = useState<DraftState>(() => emptyDraft())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  /** Issues of the last refused save, per form ('new' or the flow's id). */
  const [issues, setIssues] = useState<Record<string, CashFlowDraftIssue[]>>({})
  /** Column layout: the add form shows only after "+ Posten". */
  const [composerOpen, setComposerOpen] = useState(false)
  /** The id the last added flow was given, so its new row can be shown. */
  const lastAddedRef = useRef<string | null>(null)

  const safeFlows = Array.isArray(flows) ? flows : []
  const horizon = Math.max(1, endAge - currentAge)
  const baseYear = tax.baseYear ?? currentBaseYear()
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
  const effectiveKindFilter: 'all' | CashFlowKind =
    kindFilter !== 'all' && kindCounts[kindFilter] === 0 ? 'all' : kindFilter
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

  /**
   * Saves the draft, or returns why it cannot be saved (the form then stays
   * open with those fields marked — it used to reset and lose the entry).
   */
  const commitDraft = (state: DraftState, id?: string): CashFlowDraftIssue[] => {
    const name = state.name.trim()
    const parsedAmount = (id ? editAmountField : amountField).parse(state.amount)
    const found = cashFlowDraftIssues({
      name,
      amount: parsedAmount,
      startDate: state.startDate,
      once: state.frequency === 'once' && state.kind !== 'pension',
    })
    if (found.length > 0) return found
    const amount = Math.max(0, Math.round(parsedAmount))

    const growth = Number(state.growthRate.trim())
    const taxable = Number(state.taxablePortion.trim())
    const pension = state.kind === 'pension'
    const once = state.frequency === 'once' && !pension
    // A calendar month pins a one-off to a plan year: the year sets the age,
    // the month is kept for display.
    const startDate = once && isCompleteMonth(state.startDate) ? state.startDate.trim() : undefined
    const startAge =
      startDate !== undefined
        ? Math.min(
            endAge,
            Math.max(currentAge, currentAge + Number(startDate.slice(0, 4)) - baseYear)
          )
        : parseAge(state.startAge)
    const note = state.note.trim()
    const endAgeValue = state.frequency === 'once' ? undefined : parseAge(state.endAge)

    // Untouched seeded name: keep the key and the canonical stored name, so a
    // pure amount edit does not freeze the row into the current language.
    const keepsKey = state.nameKey !== undefined && name === state.nameSeed.trim()

    const flow: CashFlow = {
      id: id ?? createFlowId(),
      kind: state.kind,
      name: keepsKey ? state.storedName : name,
      ...(keepsKey ? { nameKey: state.nameKey } : {}),
      amount,
      // A pension is a stream; a single payment is a one-off income instead.
      frequency: pension && state.frequency === 'once' ? 'monthly' : state.frequency,
      ...(startAge !== undefined ? { startAge } : {}),
      ...(endAgeValue !== undefined ? { endAge: endAgeValue } : {}),
      ...(state.inflationLinked ? {} : { inflationLinked: false }),
      ...(state.growthRate.trim() !== '' && Number.isFinite(growth) && growth !== 0
        ? { growthRate: growth / 100 }
        : {}),
      ...(pension &&
      state.pensionTaxMode === 'share' &&
      state.taxablePortion.trim() !== '' &&
      Number.isFinite(taxable)
        ? { taxablePortion: Math.min(1, Math.max(0, taxable / 100)) }
        : {}),
      ...(pension && state.pensionTaxMode !== 'share'
        ? { pensionTaxMode: state.pensionTaxMode }
        : {}),
      ...(state.kind === 'income' && state.taxTreatment !== 'none'
        ? { taxTreatment: state.taxTreatment }
        : {}),
      ...(startDate !== undefined ? { startDate } : {}),
      ...(note !== '' ? { note } : {}),
      // Editing a switched-off flow keeps it switched off.
      ...(id && safeFlows.some((entry) => entry.id === id && !isCashFlowEnabled(entry))
        ? { enabled: false }
        : {}),
    }

    if (!id) lastAddedRef.current = flow.id
    onChange(id ? safeFlows.map((entry) => (entry.id === id ? flow : entry)) : [...safeFlows, flow])
    return []
  }

  /**
   * Focuses a field of the form: inside the edit panel through `focusField`
   * (scrolls the panel body only, never the window), elsewhere (the setup
   * wizard) with the nearest scroll that respects reduced motion.
   */
  const focusFormField = (fieldId: string) => {
    if (typeof window === 'undefined') return
    window.requestAnimationFrame(() => {
      const el = document.getElementById(fieldId)
      if (!el) return
      const body = el.closest<HTMLElement>('.ws-panel-body')
      if (body) {
        focusField(fieldId, body)
        return
      }
      el.focus({ preventScroll: true })
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
    })
  }

  const FIELD_PREFIX: Record<CashFlowDraftIssue, string> = {
    name: 'cashflow-name',
    amount: 'cashflow-amount',
    date: 'cashflow-date',
  }

  /** Saves the form, or marks what blocks it and focuses the first such field. */
  const submitDraft = (state: DraftState, id?: string): boolean => {
    const key = id ?? 'new'
    const found = commitDraft(state, id)
    setIssues((current) => {
      if (found.length === 0 && !current[key]) return current
      const next = { ...current }
      if (found.length > 0) next[key] = found
      else delete next[key]
      return next
    })
    if (found.length > 0) focusFormField(`${FIELD_PREFIX[found[0]]}-${key}`)
    return found.length === 0
  }

  /** Editing a marked field clears its mark. */
  const clearIssue = (key: string, issue: CashFlowDraftIssue) =>
    setIssues((current) => {
      if (!current[key]?.includes(issue)) return current
      const rest = current[key].filter((entry) => entry !== issue)
      const next = { ...current }
      if (rest.length > 0) next[key] = rest
      else delete next[key]
      return next
    })

  /** On/off is an ordinary edit: the draft changes, the result recomputes. */
  const handleToggle = (id: string) => {
    onChange(toggleFlow(safeFlows, id))
  }

  const handleAdd = () => {
    const addedKind = draft.kind
    if (!submitDraft(draft)) return
    setDraft(emptyDraft(addedKind))
    if (kindFilter !== 'all' && kindFilter !== addedKind) setKindFilter('all')
    if (!column) return
    // The form folds away and the new row answers: scrolled into view in the
    // column (never the window), flashed, its switch focused.
    setComposerOpen(false)
    if (lastAddedRef.current) focusFormField(`cashflow-switch-${lastAddedRef.current}`)
  }

  /** "+ Posten": opens the form at the top of the group and focuses its name. */
  const toggleComposer = () => {
    const next = !composerOpen
    setComposerOpen(next)
    if (next) focusFormField('cashflow-name-new')
  }

  /**
   * A template is a starting point, not an answer: "care costs, ages 80–90" is
   * a guess about *this* person. So the new row opens straight into its edit
   * form with the window fields focused, and the add is undoable — clicking a
   * template can no longer silently plant numbers the user never chose.
   */
  const handleAddTemplate = (template: CashFlowTemplate) => {
    const previous = safeFlows
    const flow: CashFlow = {
      id: createFlowId(),
      kind: template.kind,
      name: template.name,
      amount: template.amount,
      frequency: template.frequency,
      ...(template.startAge !== undefined ? { startAge: template.startAge } : {}),
      ...(template.endAge !== undefined && template.frequency !== 'once'
        ? { endAge: template.endAge }
        : {}),
      ...(template.kind === 'pension' ? { inflationLinked: false } : {}),
    }

    onChange([...previous, flow])
    if (kindFilter !== 'all' && kindFilter !== template.kind) setKindFilter('all')
    setEditDraft(draftFromFlow(flow, editAmountField.format, flow.name, legalRetirementAge))
    setEditingId(flow.id)

    // Scrolls the panel body only (never the window) and respects reduced motion.
    focusFormField(`cashflow-start-${flow.id}`)

    showActionToast({
      testId: 'cashflow-template-toast',
      message: t('templates.added', { name: template.name }),
      undo: {
        label: t('templates.undo'),
        testId: 'cashflow-template-undo',
        run: () => {
          setEditingId(null)
          onChange(previous)
        },
      },
    })
  }

  const handleRemove = (id: string) => {
    onChange(removeFlow(safeFlows, id))
    if (editingId === id) setEditingId(null)
    clearIssue(id, 'name')
    clearIssue(id, 'amount')
    clearIssue(id, 'date')
  }

  const frequencyLabel = (frequency: CashFlowFrequency) => t(`frequency.${frequency}`)

  /** In the column every amount carries its time base: "+5.000 €/Mon.". */
  const signedAmount = (flow: CashFlow) => {
    const amount = formatCurrency(flow.amount)
    return `${flow.kind === 'expense' ? '−' : '+'}${
      column ? tUnits(flow.frequency, { amount }) : amount
    }`
  }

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

  /** Per-form validation marks and the month/year selects' state. */
  const draftFormContext = (
    state: DraftState,
    setState: (next: DraftState) => void,
    id?: string
  ) => {
    const key = id ?? 'new'
    const formIssues = issues[key] ?? []
    const invalid = (issue: CashFlowDraftIssue) => formIssues.includes(issue)
    const errorId = (issue: CashFlowDraftIssue) => `${FIELD_PREFIX[issue]}-${key}-error`
    const errorText = (issue: CashFlowDraftIssue) =>
      invalid(issue) ? (
        <p
          id={errorId(issue)}
          className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-danger"
          data-testid={`${FIELD_PREFIX[issue]}-${key}-error`}
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t(`errors.${issue}`)}
        </p>
      ) : null
    const { year: dateYear, month: dateMonth } = splitMonth(state.startDate)
    const firstYear = baseYear
    const lastYear = baseYear + Math.max(0, endAge - currentAge)
    const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) =>
      String(firstYear + index)
    )
    if (dateYear !== '' && !years.includes(dateYear)) years.unshift(dateYear)
    const setDate = (year: string, month: string) => {
      clearIssue(key, 'date')
      const value = joinMonth(year, month)
      // The age follows the year immediately, so the two fields never
      // disagree while the form is open.
      const parsedYear = Number(year)
      const derived =
        year !== '' && Number.isFinite(parsedYear)
          ? String(Math.min(endAge, Math.max(currentAge, currentAge + parsedYear - baseYear)))
          : state.startAge
      setState({ ...state, startDate: value, startAge: derived })
    }
    return { key, invalid, errorId, errorText, dateYear, dateMonth, years, setDate }
  }

  const renderDraftForm = (
    state: DraftState,
    setState: (next: DraftState) => void,
    field: ReturnType<typeof useGroupedNumber>,
    id?: string,
    // Derived per call (a default parameter keeps this an expression body).
    { key, invalid, errorId, errorText, dateYear, dateMonth, years, setDate } = draftFormContext(
      state,
      setState,
      id
    )
  ) => (
    <form
      className="grid grid-cols-1 gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (id) {
          if (submitDraft(state, id)) setEditingId(null)
        } else {
          handleAdd()
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        {(['expense', 'income', 'pension'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={state.kind === kind}
            data-testid={id ? undefined : `cashflow-kind-${kind}`}
            onClick={() =>
              setState({
                ...state,
                kind,
                ...(kind === 'pension'
                  ? {
                      frequency: state.frequency === 'once' ? 'monthly' : state.frequency,
                      inflationLinked: false,
                      startAge:
                        state.startAge.trim() === '' ? String(legalRetirementAge) : state.startAge,
                    }
                  : state.kind === 'pension'
                    ? { inflationLinked: true, pensionTaxMode: 'share' }
                    : {}),
              })
            }
            className={cn(
              'rounded-sm inline-flex items-center gap-1.5 border border-border px-3 py-1.5 text-xs font-semibold   transition-colors',
              state.kind === kind
                ? 'bg-muted text-ink border-accent'
                : 'bg-card text-muted-foreground hover:bg-muted'
            )}
          >
            {kind === 'pension' ? (
              <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
            ) : kind === 'income' ? (
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t(`kind.${kind}`)}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
        <div className="flex flex-col @md:col-span-2">
          <Label htmlFor={`cashflow-name-${id ?? 'new'}`} className="mb-2 text-xs font-semibold  ">
            {t('fields.name')}
          </Label>
          <Input
            id={`cashflow-name-${id ?? 'new'}`}
            type="text"
            value={state.name}
            placeholder={t('fields.namePlaceholder')}
            aria-invalid={invalid('name') || undefined}
            aria-describedby={invalid('name') ? errorId('name') : undefined}
            onChange={(event) => {
              clearIssue(key, 'name')
              setState({ ...state, name: event.target.value })
            }}
            className={cn(
              'rounded-sm h-11 border border-border px-3 text-xs font-semibold  ',
              invalid('name') && 'border-danger'
            )}
          />
          {errorText('name')}
        </div>

        <div className="flex flex-col">
          <Label
            htmlFor={`cashflow-amount-${id ?? 'new'}`}
            className="mb-2 text-xs font-semibold  "
          >
            {t('fields.amount')}
          </Label>
          <Input
            id={`cashflow-amount-${id ?? 'new'}`}
            ref={field.inputRef}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={state.amount}
            aria-invalid={invalid('amount') || undefined}
            aria-describedby={invalid('amount') ? errorId('amount') : undefined}
            onChange={(event) => {
              clearIssue(key, 'amount')
              setState({ ...state, amount: field.handleChange(event).display })
            }}
            className={cn(
              'rounded-sm h-11 border border-border px-3 text-xs font-semibold  ',
              invalid('amount') && 'border-danger'
            )}
          />
          {errorText('amount')}
        </div>

        <div className="flex flex-col">
          <Label
            htmlFor={`cashflow-frequency-${id ?? 'new'}`}
            className="mb-2 text-xs font-semibold  "
          >
            {t('fields.frequency')}
          </Label>
          <Select
            value={state.frequency}
            onValueChange={(value) =>
              isCashFlowFrequency(value) && setState({ ...state, frequency: value })
            }
          >
            <SelectTrigger
              id={`cashflow-frequency-${id ?? 'new'}`}
              className="rounded-sm h-11 border border-border"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CASHFLOW_FREQUENCIES.filter(
                (frequency) => state.kind !== 'pension' || frequency !== 'once'
              ).map((frequency) => (
                <SelectItem key={frequency} value={frequency}>
                  {frequencyLabel(frequency)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col">
          <Label htmlFor={`cashflow-start-${id ?? 'new'}`} className="mb-2 text-xs font-semibold  ">
            {state.frequency === 'once' ? t('fields.atAge') : t('fields.startAge')}
          </Label>
          <Input
            id={`cashflow-start-${id ?? 'new'}`}
            type="number"
            inputMode="numeric"
            min={currentAge}
            max={endAge}
            aria-describedby={
              state.kind === 'income' && state.frequency === 'once'
                ? `cashflow-credit-${key}`
                : undefined
            }
            value={state.startAge}
            placeholder={String(state.kind === 'pension' ? legalRetirementAge : currentAge)}
            onChange={(event) =>
              setState({ ...state, startAge: event.target.value, startDate: '' })
            }
            className="rounded-sm h-11 border border-border px-3 text-xs font-semibold"
          />
          {state.kind === 'income' && state.frequency === 'once' && (
            <span id={`cashflow-credit-${key}`} className="mt-1 text-xs text-muted-foreground">
              {creditLabel(parseAge(state.startAge) ?? currentAge)}
            </span>
          )}
        </div>

        {state.frequency === 'once' && state.kind !== 'pension' && (
          // Two selects instead of <input type="month">, which desktop Safari
          // and Firefox render as a free text box that silently dropped
          // anything not typed as YYYY-MM. Stored as "YYYY-MM" all the same.
          <fieldset
            className="flex min-w-0 flex-col"
            aria-describedby={[`cashflow-date-${key}-hint`, invalid('date') ? errorId('date') : '']
              .filter(Boolean)
              .join(' ')}
          >
            <legend className="mb-2 text-xs font-semibold">{t('fields.startDate')}</legend>
            <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
              <select
                id={`cashflow-date-${key}`}
                aria-label={t('fields.startMonth')}
                aria-invalid={invalid('date') || undefined}
                value={dateMonth}
                onChange={(event) => setDate(dateYear, event.target.value)}
                className={cn(
                  'rounded-sm h-11 min-w-0 border border-border bg-card px-2 text-xs font-semibold',
                  invalid('date') && dateMonth === '' && 'border-danger'
                )}
              >
                <option value="">{t('fields.noMonth')}</option>
                {MONTHS.map((month) => (
                  <option key={month} value={month}>
                    {format.dateTime(new Date(2000, Number(month) - 1, 1), { month: 'long' })}
                  </option>
                ))}
              </select>
              <select
                id={`cashflow-date-year-${key}`}
                aria-label={t('fields.startYear')}
                aria-invalid={invalid('date') || undefined}
                value={dateYear}
                onChange={(event) => setDate(event.target.value, dateMonth)}
                className={cn(
                  'rounded-sm h-11 min-w-0 border border-border bg-card px-2 text-xs font-semibold tabular-nums',
                  invalid('date') && dateYear === '' && 'border-danger'
                )}
              >
                <option value="">{t('fields.noYear')}</option>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>
            <span
              id={`cashflow-date-${key}-hint`}
              className="mt-1 text-xs font-medium text-muted-foreground"
            >
              {t('fields.startDateHint')}
            </span>
            {errorText('date')}
          </fieldset>
        )}

        {state.frequency !== 'once' && (
          <div className="flex flex-col">
            <Label htmlFor={`cashflow-end-${id ?? 'new'}`} className="mb-2 text-xs font-semibold  ">
              {t('fields.endAge')}
            </Label>
            <Input
              id={`cashflow-end-${id ?? 'new'}`}
              type="number"
              inputMode="numeric"
              min={currentAge}
              max={endAge}
              value={state.endAge}
              placeholder={String(endAge)}
              onChange={(event) => setState({ ...state, endAge: event.target.value })}
              className="rounded-sm h-11 border border-border px-3 text-xs font-semibold"
            />
          </div>
        )}
      </div>

      <div className="rounded-sm space-y-3 border border-dashed border-ink/40 px-3 py-3">
        <button
          type="button"
          onClick={() => setAdvancedOpen((open) => !open)}
          aria-expanded={advancedOpen}
          className="text-xs font-semibold   text-accent"
        >
          {advancedOpen ? t('advanced.hide') : t('advanced.show')}
        </button>
        {advancedOpen && (
          <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
            <label className="flex items-start gap-2 text-xs font-semibold leading-snug text-ink">
              <input
                type="checkbox"
                checked={state.inflationLinked}
                onChange={(event) => setState({ ...state, inflationLinked: event.target.checked })}
                className="rounded-sm mt-0.5 h-4 w-4 border border-border accent-accent"
              />
              <span>
                {t('fields.inflationLinked')}
                <span className="mt-0.5 block font-medium normal-case text-muted-foreground">
                  {state.inflationLinked
                    ? t('fields.inflationLinkedOn')
                    : state.kind === 'pension'
                      ? t('fields.pensionIndexedOff')
                      : t('fields.inflationLinkedOff')}
                </span>
              </span>
            </label>
            <div className="flex flex-col">
              <Label
                htmlFor={`cashflow-growth-${id ?? 'new'}`}
                className="mb-2 text-xs font-semibold  "
              >
                {t('fields.growthRate')}
              </Label>
              <Input
                id={`cashflow-growth-${id ?? 'new'}`}
                type="number"
                inputMode="decimal"
                step="0.1"
                value={state.growthRate}
                placeholder="0"
                onChange={(event) => setState({ ...state, growthRate: event.target.value })}
                className="rounded-sm h-10 border border-border px-3 text-xs font-semibold"
              />
              <span className="mt-1 text-xs font-medium text-muted-foreground">
                {t('fields.growthRateHint')}
              </span>
            </div>
            {state.kind === 'pension' && (
              <div className="flex flex-col @md:col-span-2">
                <Label
                  htmlFor={`cashflow-pension-tax-${id ?? 'new'}`}
                  className="mb-2 text-xs font-semibold  "
                >
                  {t('fields.pensionTaxMode')}
                </Label>
                <Select
                  value={state.pensionTaxMode}
                  onValueChange={(value) =>
                    isPensionTaxMode(value) && setState({ ...state, pensionTaxMode: value })
                  }
                >
                  <SelectTrigger
                    id={`cashflow-pension-tax-${id ?? 'new'}`}
                    className="rounded-sm h-11 border border-border text-xs "
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PENSION_TAX_MODES.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {t(`fields.pensionTaxModeOptions.${mode}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="mt-1 text-xs font-medium text-muted-foreground">
                  {t('fields.pensionTaxModeHint', {
                    year: yearForAge(
                      parseAge(state.startAge) ?? legalRetirementAge,
                      currentAge,
                      taxContext
                    ),
                  })}
                </span>
              </div>
            )}
            {state.kind === 'income' && (
              <div className="flex flex-col @md:col-span-2">
                <Label
                  htmlFor={`cashflow-tax-${id ?? 'new'}`}
                  className="mb-2 text-xs font-semibold  "
                >
                  {t('fields.taxTreatment')}
                </Label>
                <Select
                  value={state.taxTreatment}
                  onValueChange={(value) =>
                    isIncomeTaxTreatment(value) && setState({ ...state, taxTreatment: value })
                  }
                >
                  <SelectTrigger
                    id={`cashflow-tax-${id ?? 'new'}`}
                    className="rounded-sm h-11 border border-border text-xs "
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INCOME_TAX_TREATMENTS.map((treatment) => (
                      <SelectItem key={treatment} value={treatment}>
                        {t(`fields.taxTreatmentOptions.${treatment}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="mt-1 text-xs font-medium text-muted-foreground">
                  {t('fields.taxTreatmentHint')}
                </span>
              </div>
            )}
            <div className="flex flex-col @md:col-span-2">
              <Label
                htmlFor={`cashflow-note-${id ?? 'new'}`}
                className="mb-2 text-xs font-semibold  "
              >
                {t('fields.note')}
              </Label>
              <Input
                id={`cashflow-note-${id ?? 'new'}`}
                type="text"
                maxLength={240}
                value={state.note}
                placeholder={t('fields.notePlaceholder')}
                onChange={(event) => setState({ ...state, note: event.target.value })}
                className="rounded-sm h-10 border border-border px-3 text-xs font-medium normal-case "
              />
            </div>
            {state.kind === 'pension' && state.pensionTaxMode === 'share' && (
              <div className="flex flex-col">
                <Label
                  htmlFor={`cashflow-taxable-${id ?? 'new'}`}
                  className="mb-2 text-xs font-semibold  "
                >
                  {t('fields.taxablePortion')}
                </Label>
                <Input
                  id={`cashflow-taxable-${id ?? 'new'}`}
                  type="number"
                  inputMode="decimal"
                  step="1"
                  min={0}
                  max={100}
                  value={state.taxablePortion}
                  placeholder={String(Math.round((tax.pensionTaxablePortion ?? 0) * 100))}
                  onChange={(event) => setState({ ...state, taxablePortion: event.target.value })}
                  className="rounded-sm h-10 border border-border px-3 text-xs font-semibold"
                />
                <span className="mt-1 text-xs font-medium text-muted-foreground">
                  {t('fields.taxablePortionHint', {
                    portion: format.number(tax.pensionTaxablePortion ?? 0, {
                      style: 'percent',
                      maximumFractionDigits: 0,
                    }),
                  })}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          data-testid={id ? `cashflow-save-${id}` : 'cashflow-add'}
          className="h-11 flex-1 px-6"
        >
          {id ? t('actions.save') : t('actions.add')}
        </Button>
        {id && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11"
            onClick={() => {
              clearIssue(key, 'name')
              clearIssue(key, 'amount')
              clearIssue(key, 'date')
              setEditingId(null)
            }}
          >
            {t('actions.cancel')}
          </Button>
        )}
      </div>
    </form>
  )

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

  const filterBar = safeFlows.length >= 6 && presentKinds.length >= 2 && (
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

  // Compact rows below 36rem (the control column, phones): name and signed
  // amount on one line, period and details under it, the note on one clipped
  // line. From 36rem (the setup wizard) period and amount get their own
  // columns. The actions never scroll away.
  const table = safeFlows.length > 0 && (
    <div className="rounded-sm overflow-x-auto border border-border bg-card shadow-sm">
      <table className="table-own-padding w-full">
        <thead className="border-b border-border bg-muted">
          <tr>
            {/* The switch column: its word lives in each switch's
                      tooltip; the header only names it for screen readers. */}
            <th className="w-12 py-1.5 pl-2 pr-0 text-left text-xs font-semibold text-muted-foreground">
              <span className="sr-only">{t('switch.label')}</span>
            </th>
            <th className="px-3 py-1.5 text-left text-xs font-semibold text-muted-foreground">
              {t('table.item')}
            </th>
            <th className="hidden px-3 py-1.5 text-left text-xs font-semibold text-muted-foreground @xl:table-cell">
              {t('table.period')}
            </th>
            <th className="hidden px-3 py-1.5 text-right text-xs font-semibold text-muted-foreground @xl:table-cell">
              {t('table.amount')}
            </th>
            <th className="w-[4.75rem] whitespace-nowrap px-1 py-1.5 text-center text-xs font-semibold text-muted-foreground @max-[19rem]:w-10">
              {/* Too narrow for the word over stacked buttons: it stays
                      for screen readers only. */}
              <span className="@max-[19rem]:sr-only">{t('table.actions')}</span>
            </th>
          </tr>
        </thead>
        {filteredGroups.map((group) => {
          const groupOff = group.flows.filter((flow) => !isCashFlowEnabled(flow)).length
          return (
            <tbody key={group.key} className="divide-y divide-border border-t border-border">
              <tr className="bg-muted/40" data-testid={`cashflow-group-${group.key}`}>
                <td colSpan={5} className="px-3 py-1 text-xs font-semibold   text-muted-foreground">
                  {/* `w-0 min-w-full`: a full-width row must not hand its
                          width to the columns it spans (it would widen the
                          switch column at the name's expense). */}
                  <span className="block w-0 min-w-full">
                    {t(`table.groups.${group.key}`, { count: group.flows.length - groupOff })}
                    {groupOff > 0 && ` · ${t('table.switchedOff', { count: groupOff })}`}
                  </span>
                </td>
              </tr>
              {group.flows.map((flow) => {
                const on = isCashFlowEnabled(flow)
                return editingId === flow.id ? (
                  <tr key={flow.id} className="bg-accent/5">
                    <td colSpan={5} className="px-3 py-3">
                      <div className="w-0 min-w-full">
                        {renderDraftForm(editDraft, setEditDraft, editAmountField, flow.id)}
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr
                    key={flow.id}
                    data-field-wrapper
                    data-testid={`cashflow-row-${flow.id}`}
                    data-enabled={on ? 'true' : 'false'}
                    className={on ? undefined : 'bg-muted/30'}
                  >
                    <td className="w-px py-1.5 pl-2 pr-0 align-top @xl:align-middle">
                      <FlowSwitch
                        id={`cashflow-switch-${flow.id}`}
                        name={displayName(flow)}
                        on={on}
                        onToggle={() => handleToggle(flow.id)}
                      />
                    </td>
                    {/* The name cell takes whatever the switch and the actions
                            leave: its text wraps between words (hyphenated where the
                            browser can), and only a single word wider than the whole
                            cell breaks inside — so the table never outgrows its frame
                            and the actions column stays in view down to 320px. */}
                    <td className="py-2 pl-2 pr-1 text-left align-top hyphens-auto [overflow-wrap:anywhere] @xl:px-3 @xl:align-middle">
                      {/* Name and amount share a line while both fit at full
                              length; otherwise the amount drops under the name
                              (right-aligned) rather than squeezing it. */}
                      <span
                        className={cn(
                          'flex flex-wrap items-start gap-x-1.5 text-xs font-semibold leading-[1.125rem] @md:text-[13px]',
                          !on && 'text-muted-foreground'
                        )}
                      >
                        {/* Icon and name stay together; the pair shrinks as one. */}
                        <span className="flex min-w-0 flex-[1_1_auto] items-start gap-x-1.5">
                          {flow.kind === 'pension' ? (
                            <Landmark
                              className={cn(
                                'mt-0.5 h-3.5 w-3.5 shrink-0',
                                on ? 'text-accent' : 'opacity-50'
                              )}
                              aria-label={t('kind.pension')}
                            />
                          ) : flow.kind === 'income' ? (
                            <ArrowUpRight
                              className={cn(
                                'mt-0.5 h-3.5 w-3.5 shrink-0',
                                on ? 'text-ok' : 'opacity-50'
                              )}
                              aria-label={t('kind.income')}
                            />
                          ) : (
                            <ArrowDownRight
                              className={cn(
                                'mt-0.5 h-3.5 w-3.5 shrink-0',
                                on ? 'text-viz-orange' : 'opacity-50'
                              )}
                              aria-label={t('kind.expense')}
                            />
                          )}
                          <span className="min-w-0" data-testid={`cashflow-name-${flow.id}`}>
                            {displayName(flow)}
                            {!on && <FlowOffTag testId={`cashflow-off-${flow.id}`} />}
                          </span>
                        </span>
                        <span
                          className={cn(
                            'ml-auto shrink-0 whitespace-nowrap pl-1 tabular-nums @xl:hidden',
                            !on
                              ? 'text-muted-foreground'
                              : flow.kind === 'expense'
                                ? 'text-ink'
                                : 'text-ok'
                          )}
                        >
                          {column ? (
                            <FlowAmountEditor
                              name={displayName(flow)}
                              amount={flow.amount}
                              formatted={signedAmount(flow)}
                              frequency={frequencyLabel(flow.frequency)}
                              onCommit={(amount) =>
                                onChange(
                                  safeFlows.map((entry) =>
                                    entry.id === flow.id ? { ...entry, amount } : entry
                                  )
                                )
                              }
                            />
                          ) : (
                            signedAmount(flow)
                          )}
                        </span>
                      </span>
                      <span className="mt-0.5 block pl-5 text-xs text-muted-foreground">
                        {/* Narrow containers fold the period column into this line. */}
                        <span className="@xl:hidden">{windowLabel(flow)} · </span>
                        {frequencyLabel(flow.frequency)}
                        {on && flow.kind === 'income' && flow.frequency === 'once'
                          ? ` · ${creditLabel(flow.startAge ?? currentAge)}`
                          : ''}
                        {flow.inflationLinked === false ? ` · ${t('fields.nominalTag')}` : ''}
                        {flow.growthRate
                          ? ` · ${format.number(flow.growthRate, { style: 'percent', maximumFractionDigits: 1 })}`
                          : ''}
                        {(() => {
                          const summary = taxByFlow.get(flow.id)
                          return summary && flow.kind === 'income'
                            ? ` · ${t('fields.taxTag', {
                                tax: formatCurrency(Math.round(summary.tax)),
                                net: formatCurrency(Math.round(summary.net)),
                              })}`
                            : ''
                        })()}
                      </span>
                      {/* One line; the whole note is its title and in the edit form.
                              `w-0 min-w-full`: the clipped line must not widen the column. */}
                      {flow.note && (
                        <span
                          className="mt-0.5 block w-0 min-w-full truncate pl-5 text-xs text-muted-foreground"
                          title={flow.note}
                          data-testid={`cashflow-note-${flow.id}`}
                        >
                          {flow.note}
                        </span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 text-left text-xs text-muted-foreground @xl:table-cell">
                      {windowLabel(flow)}
                    </td>
                    <td
                      className={cn(
                        'hidden whitespace-nowrap px-3 py-2 text-right align-middle text-[13px] font-semibold tabular-nums @xl:table-cell',
                        !on
                          ? 'text-muted-foreground'
                          : flow.kind === 'expense'
                            ? 'text-ink'
                            : 'text-ok'
                      )}
                    >
                      {signedAmount(flow)}
                    </td>
                    <td className="w-px whitespace-nowrap px-1 py-1 text-center align-top @xl:align-middle">
                      {/* Below 19rem (a 320px phone's panel) edit and delete
                              stack, so the name keeps room for a whole word. */}
                      <div className="flex items-center justify-center gap-0.5 @max-[19rem]:flex-col">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-ink hover:bg-action hover:text-action-foreground"
                          data-row-action="edit"
                          aria-label={`${t('actions.edit')}: ${displayName(flow)}`}
                          onClick={() => {
                            setEditDraft(
                              draftFromFlow(
                                flow,
                                editAmountField.format,
                                displayName(flow),
                                legalRetirementAge
                              )
                            )
                            setEditingId(flow.id)
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-ink hover:bg-danger hover:text-on-hue"
                          data-row-action="remove"
                          aria-label={`${t('actions.remove')}: ${displayName(flow)}`}
                          onClick={() => handleRemove(flow.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
    </div>
  )

  const templatePicker = availableTemplates.length > 0 && (
    <div className="space-y-2">
      <p className="text-xs font-semibold   text-muted-foreground">{t('templates.label')}</p>
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
        {availableTemplates.map((template) => (
          <button
            key={template.key}
            type="button"
            onClick={() => handleAddTemplate(template)}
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
        <dl
          className={cn(
            'space-y-1.5 text-xs font-semibold   text-muted-foreground',
            !column && 'mt-4 border-t border-dashed border-border pt-3'
          )}
        >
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

  // The control column: "+ Posten" leads the group and opens the form right
  // there; the list follows, then the timeline (folded) and the totals.
  if (column) {
    // With nothing in the plan yet the form is what the group is for.
    const showComposer = composerOpen || safeFlows.length === 0
    return (
      <div className="@container space-y-4" data-testid="cashflow-list" lang={locale}>
        <div className="ws-flows-top">
          <button
            type="button"
            className="ws-flows-add"
            data-testid="cashflow-add-open"
            aria-expanded={showComposer}
            aria-controls="cashflow-composer"
            onClick={toggleComposer}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tColumn('add')}
          </button>
          <span className="ws-flows-count" data-testid="cashflow-count">
            {tColumn('count', { count: safeFlows.length })}
            {safeFlows.length > 0 &&
              ` · ${
                switchedOffCount > 0
                  ? tColumn('off', { count: switchedOffCount })
                  : tColumn('allOn')
              }`}
          </span>
        </div>
        {showComposer && (
          <div id="cashflow-composer" className="ws-flows-composer" data-testid="cashflow-composer">
            {emptyHint}
            {renderDraftForm(draft, setDraft, amountField)}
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

  return (
    // A query container: the list sits in the full-width setup wizard and in
    // narrow cards, so its layout follows its own width rather than the
    // viewport's.
    <div className="@container space-y-4" data-testid="cashflow-list" lang={locale}>
      {!compact && (
        <div className="flex items-center gap-2 text-xs font-semibold   text-muted-foreground">
          <span>{t('listTitle')}</span>
          <InfoTip content={t('intro')} label={t('listTitle')} side="bottom" />
        </div>
      )}

      {timeline}
      {filterBar}
      {table}
      {templatePicker}

      <div
        className={cn(
          'rounded-sm border border-border px-4 py-4 shadow-sm',
          safeFlows.length === 0 ? 'bg-gradient-to-br from-accent/5 to-amber/5' : 'bg-card'
        )}
      >
        {emptyHint}
        {renderDraftForm(draft, setDraft, amountField)}
        {totalsList}
      </div>
    </div>
  )
}
