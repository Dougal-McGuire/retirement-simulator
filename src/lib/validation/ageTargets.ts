import { numberFormat } from '@/lib/format/money'
import { getNumberSeparators, parseGroupedNumber } from '@/lib/utils/numberFormat'
import { parseWholeNumber } from '@/lib/utils/wholeNumber'

export interface AgeTargetSettings {
  // A transferred budget can be an exact fraction of an annual cost.
  // The first follow-up edit replaces it with the user's own text.
  budgetOverride: { text: string; locale: string } | { amount: number } | null
  probability: string
  endOverride: string | null
  maxOverride: string | null
}

function field(raw: string, value: number, fallback: number, min: number, max?: number) {
  const valid = Number.isFinite(value) && value >= min && (max === undefined || value <= max)
  return { raw, value, fallback, min, max, valid }
}

export type AgeTargetField = ReturnType<typeof field>

export function plainBudget(value: number, locale: string) {
  return numberFormat(locale, { useGrouping: false, maximumFractionDigits: 2 }).format(value)
}

/** The planner asks for a whole target percentage. Accept a pasted percent
 * sign or trailing zeros without rounding fractional targets. */
function targetPercent(raw: string) {
  const token = /^\+?(\d+)(?:[,.]0+)?\s*%?$/.exec(raw.trim())
  return token ? parseWholeNumber(token[1]) : NaN
}

/** Resolve the same values for display, result identity and the worker.
 * Unfinished or rejected text belongs to this test only, never to the plan. */
export function ageTargets(
  { budgetOverride, probability, endOverride, maxOverride }: AgeTargetSettings,
  plan: { currentAge: number; endAge: number; monthlyBudget: number },
  locale: string
) {
  // A language switch must not reinterpret a refused “4,200” as €4,200.
  const typed = budgetOverride && 'text' in budgetOverride ? budgetOverride : null
  const amount = typed
    ? parseGroupedNumber(typed.text, getNumberSeparators(typed.locale))
    : budgetOverride && 'amount' in budgetOverride
      ? budgetOverride.amount
      : plan.monthlyBudget
  const text =
    typed && (typed.locale === locale || !Number.isFinite(amount) || amount < 0)
      ? typed.text
      : plainBudget(amount, locale)
  // A plan year need not divide evenly into twelve whole-cent amounts.
  // Keep the worker's input intact. Only the editable text and its keyboard
  // steps use the displayed cents. An explicit monthly entry is already exact.
  const displayed = typed ? amount : Number(plainBudget(amount, 'en'))
  const yearCents = Math.round(amount * 1200)
  const budget = {
    ...field(text, amount, plan.monthlyBudget, 0),
    displayed,
    yearly: yearCents / 100,
    rounded: !typed && Number.isFinite(amount) && Math.round(displayed * 100) * 12 !== yearCents,
  }
  const goal = field(probability, targetPercent(probability), 90, 1, 100)
  const rawEnd = endOverride ?? String(plan.endAge)
  const end = field(rawEnd, parseWholeNumber(rawEnd), plan.endAge, plan.currentAge, 120)
  // Follow the horizon only while the limit is automatic. Keep an explicit
  // limit visible for correction if a shorter horizon rules it out.
  const upper = Math.min(end.valid ? end.value : plan.endAge, 100)
  const rawMax = maxOverride ?? String(upper)
  const maxAge = field(rawMax, parseWholeNumber(rawMax), upper, plan.currentAge, upper)
  return {
    budget,
    probability: goal,
    end,
    maxAge,
    valid: budget.valid && goal.valid && end.valid && maxAge.valid,
  }
}
