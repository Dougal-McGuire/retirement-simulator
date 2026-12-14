import {
  caretIndexForSignificant,
  countSignificantChars,
  formatGroupedDraft,
  getNumberSeparators,
  normalizedAmount,
  type NumberSeparators,
} from './numberFormat'

interface Edit {
  previous: string
  raw: string
  caret: number
  inserted: string | null
}

/** Remove only the grouping we supplied before the keystroke. For instance,
 * deleting the last digit of 1,234 must leave 123. A fresh paste of 1,23
 * into the same box is a decimal entry, with none of the old punctuation. */
function withoutOldGroups(edit: Edit, locale: string, separators: NumberSeparators) {
  const { previous, raw, caret, inserted } = edit
  const group = separators.group
  if (!previous.includes(group)) return raw
  const prior = normalizedAmount(previous, separators, 2)
  if (prior === null || formatGroupedDraft(prior, locale, separators) !== previous) return raw
  const added = inserted ?? ''
  const start = caret - added.length
  if (start < 0 || raw.slice(start, caret) !== added) return raw
  const before = raw.slice(0, start)
  const after = raw.slice(caret)
  if (
    before.length + after.length > previous.length ||
    !previous.startsWith(before) ||
    !previous.endsWith(after)
  )
    return raw
  return before.replaceAll(group, '') + added + after.replaceAll(group, '')
}

/** Preserve a refused draft and its insertion point, including every extra
 * decimal. Valid numbers get local grouping, with the caret kept relative
 * to the digits still to its right. */
export function editGroupedNumber(
  edit: Edit,
  locale: string,
  separators: NumberSeparators,
  maximumFractionDigits: 0 | 2
) {
  const { raw, caret, inserted } = edit
  const original = { display: raw, caret }
  const source = withoutOldGroups(edit, locale, separators)
  const normalized = normalizedAmount(source, separators, maximumFractionDigits)
  if (normalized === null) return original
  // Leave the user's own separator intact while 1.2 can still become 1.200
  // in German. Reformat a complete paste immediately.
  if (
    (inserted?.length ?? 0) <= 1 &&
    source === raw &&
    source.includes(separators.group) &&
    /^[+-]?[1-9]\d{0,2}[.,]\d{0,2}$/.test(source)
  )
    return original

  const display = formatGroupedDraft(normalized, locale, separators)
  if (display === raw) return original
  if (caret === raw.length) return { display, caret: display.length }
  const rest = countSignificantChars(raw.slice(caret), separators)
  const count = countSignificantChars(display, separators) - rest
  return { display, caret: caretIndexForSignificant(display, count, separators) }
}

/** A language switch can remount a money field mid-edit. Parse the
 * original notation first, so an invalid third decimal can never turn
 * into a thousands group in the new language. Keep any trailing zeros. */
export function localAmountDraft(
  { display, locale: source }: { display: string; locale: string },
  locale: string
) {
  const plain = normalizedAmount(display, getNumberSeparators(source), 2)
  return {
    display:
      plain === null || source === locale
        ? display
        : formatGroupedDraft(plain, locale, getNumberSeparators(locale)),
    numeric: plain === null ? NaN : Number(plain),
  }
}
