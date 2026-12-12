import type { Locale } from '@/i18n/config'
import type { Plan } from '@/types'

export const MAX_PLAN_NAME_LENGTH = 60

/** Match the name input's UTF-16 limit without cutting a generated label or its counter mid-character. */
export function fitPlanName(stem: string, suffix = ''): string {
  const limit = MAX_PLAN_NAME_LENGTH - suffix.length
  if (stem.length <= limit) return stem + suffix
  let prefix = ''
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
    stem
  )) {
    if (prefix.length + segment.length > limit) break
    prefix += segment
  }
  return prefix.trimEnd() + suffix
}

// The store runs outside next-intl. Keep this small list in sync with
// plans.defaultNames in both catalogs (checked in plans.test.ts).
export const BUILT_IN_NAMES = {
  base: { en: 'Base plan', de: 'Basisplan' },
  demo: { en: 'Example plan', de: 'Beispielplan' },
} as const satisfies Record<string, Record<Locale, string>>

type BuiltInNameKey = keyof typeof BUILT_IN_NAMES

const isBuiltInNameKey = (value: string | undefined): value is BuiltInNameKey =>
  typeof value === 'string' && Object.hasOwn(BUILT_IN_NAMES, value)

const counter = (name: string) => name.match(/ \(\d+\)$/)?.[0] ?? ''

/** Reserve every label a built-in can have after a language switch. */
export function planNameAliases({ name, nameKey }: Pick<Plan, 'name' | 'nameKey'>) {
  if (!isBuiltInNameKey(nameKey)) return [name]
  const suffix = counter(name)
  return [name, ...Object.values(BUILT_IN_NAMES[nameKey]).map((label) => label + suffix)]
}

/**
 * Display name for a plan: built-in plans follow the UI language, user-named
 * plans always render exactly what the user typed.
 */
export function planDisplayName(plan: Plan, translate: (key: string) => string): string {
  if (isBuiltInNameKey(plan.nameKey)) {
    return translate(`defaultNames.${plan.nameKey}`) + counter(plan.name)
  }
  return plan.name
}
