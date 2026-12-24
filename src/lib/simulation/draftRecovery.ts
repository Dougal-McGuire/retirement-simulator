import type { CashFlow, SimulationParams } from '@/types'
import { hasTimelineErrors, timelineIssues } from '@/lib/validation/fieldValidation'
import { applyCashFlows, isCashFlowEnabled, withCashFlowEnabled } from './cashFlows'
import { buildFieldChanges, sameFlowTerms, type FieldChange } from './draftChanges'

/** In each pair, `from` is the earlier value and `to` the one on screen. */
export type RecoveryConflict =
  | { type: 'fields'; id: string; changes: FieldChange[] }
  | { type: 'flow'; id: string; from?: CashFlow; to?: CashFlow }

export interface DraftRecovery {
  params: SimulationParams
  conflicts: RecoveryConflict[]
}

const sameFlow = (a?: CashFlow, b?: CashFlow) =>
  a === b || Boolean(a && b && isCashFlowEnabled(a) === isCashFlowEnabled(b) && sameFlowTerms(a, b))

/** Keep independent changes on both sides of a choice. The name belongs
 * with its translation key, and dates with their age window. An amount
 * must never cross a change in kind or frequency (e.g. monthly to annual). */
function mergeEntry(base: CashFlow, earlier: CashFlow, latest: CashFlow) {
  const enabled =
    isCashFlowEnabled(base) === isCashFlowEnabled(earlier)
      ? isCashFlowEnabled(latest)
      : isCashFlowEnabled(earlier)
  const from = withCashFlowEnabled(earlier, enabled)
  const to = withCashFlowEnabled(latest, enabled)
  const sameUnits = [earlier, latest].every(
    (flow) => flow.kind === base.kind && flow.frequency === base.frequency
  )
  const terms: (keyof CashFlow)[][] = [
    ['amount'],
    ['startAge', 'endAge', 'startDate'],
    ['inflationLinked', 'growthRate'],
    ['taxTreatment', 'taxablePortion', 'pensionTaxMode'],
    ['insuranceRate'],
    ['startOptions'],
  ]
  const groups: (keyof CashFlow)[][] = [['name', 'nameKey'], ['note']]
  if (sameUnits) groups.push(...terms)
  else groups.push(['kind', 'frequency', ...terms.flat()])
  const copy = <K extends keyof CashFlow>(target: CashFlow, source: CashFlow, keys: K[]) => {
    for (const key of keys) target[key] = source[key]
  }
  for (const keys of groups) {
    const unchanged = (flow: CashFlow) => keys.every((key) => flow[key] === base[key])
    if (unchanged(earlier)) copy(from, latest, keys)
    else if (unchanged(latest)) copy(to, earlier, keys)
  }
  return { from, to }
}

/**
 * Undo within one plan, so identity is always the id. Two groceries with
 * the same label are two entries. Keep the latest order and append missing
 * items in the order they had before the action.
 */
function recoverFlows(
  after: CashFlow[],
  before: CashFlow[],
  latest: CashFlow[],
  chooseEarlier: (conflict: RecoveryConflict) => boolean
) {
  const index = (list: CashFlow[]) => new Map(list.map((flow) => [flow.id, flow]))
  const base = index(after)
  const prior = index(before)
  const current = index(latest)
  const result: CashFlow[] = []
  for (const id of new Set([...current.keys(), ...prior.keys()])) {
    const original = base.get(id)
    let from = prior.get(id)
    let to = current.get(id)
    if (sameFlow(original, from) || sameFlow(from, to)) {
      if (to) result.push(to)
      continue
    }
    if (!sameFlow(original, to)) {
      if (original && from && to) {
        const merged = mergeEntry(original, from, to)
        from = merged.from
        to = merged.to
      }
      if (!sameFlow(from, to) && !chooseEarlier({ type: 'flow', id: `flow:${id}`, from, to })) {
        if (to) result.push(to)
        continue
      }
    }
    if (from) result.push(from)
  }
  return result
}

/** Two otherwise valid timelines can become invalid if only one age is put back.
 * Offer just the affected pair together, keeping unrelated ages independent. */
function linkedAges(before: SimulationParams, latest: SimulationParams): Set<string> {
  if (hasTimelineErrors(before) || hasTimelineErrors(latest)) return new Set()
  return new Set(
    [
      { ...before, retirementAge: latest.retirementAge },
      { ...latest, retirementAge: before.retirementAge },
    ]
      .flatMap(timelineIssues)
      .filter((issue) => issue.severity === 'error')
      .flatMap((issue) => issue.fields)
  )
}

/**
 * Reapply only the difference from the state immediately after an action
 * back to the state before it. The saved version may itself have changed
 * since then. Conflicts default to the newer values, and are always listed
 * so the dialog can offer either value without mutating the working copy.
 */
export function recoverDraft(
  after: SimulationParams,
  before: SimulationParams,
  latest: SimulationParams,
  earlier: ReadonlySet<string> = new Set()
): DraftRecovery {
  if (latest === after) return { params: before, conflicts: [] }
  const conflicts: RecoveryConflict[] = []
  const chooseEarlier = (conflict: RecoveryConflict) => {
    conflicts.push(conflict)
    return earlier.has(conflict.id)
  }
  let params = latest
  const keys = (target: SimulationParams) =>
    new Set(buildFieldChanges(after, target).map((change) => change.key))
  const restore = keys(before)
  const edited = keys(latest)
  const differences = buildFieldChanges(before, latest)
  const restoreFields = (changes: FieldChange[]) => {
    for (const change of changes) params = { ...params, ...change.revert(params) }
  }
  const link = (id: string, fields: Set<string>) => {
    const changes = differences.filter((change) => fields.has(change.key))
    if (
      !changes.some((change) => restore.has(change.key)) ||
      !changes.some((change) => edited.has(change.key))
    )
      return
    if (chooseEarlier({ type: 'fields', id, changes })) restoreFields(changes)
    for (const change of changes) restore.delete(change.key)
  }
  link('timeline', linkedAges(before, latest))
  // Return is a percentage of acquisition cost. It can be restored across
  // a resize, but never independently of an empty opening portfolio.
  if (before.currentAssets === 0 || latest.currentAssets === 0) {
    link('portfolio', new Set(['currentAssets', 'initialUnrealizedGain']))
  }
  for (const change of differences) {
    if (!restore.has(change.key)) continue
    if (
      !edited.has(change.key) ||
      chooseEarlier({ type: 'fields', id: change.id, changes: [change] })
    ) {
      restoreFields([change])
    }
  }
  const cashFlows = recoverFlows(after.cashFlows, before.cashFlows, latest.cashFlows, chooseEarlier)
  if (
    params === latest &&
    cashFlows.length === latest.cashFlows.length &&
    cashFlows.every((flow, i) => sameFlow(flow, latest.cashFlows[i]))
  ) {
    return { params: latest, conflicts }
  }
  return { params: applyCashFlows({ ...params, cashFlows }), conflicts }
}
