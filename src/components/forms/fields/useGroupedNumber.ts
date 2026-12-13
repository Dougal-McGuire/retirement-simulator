'use client'

import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useLocale } from 'next-intl'
import {
  formatGroupedValue,
  getNumberSeparators,
  parseGroupedNumber,
  type NumberSeparators,
} from '@/lib/utils/numberFormat'
import { editGroupedNumber } from '@/lib/utils/groupedEntry'

export interface GroupedChange {
  /** The re-grouped string that should be shown in the input. */
  display: string
  /** Parsed numeric value, or NaN while the field is empty/partial. */
  numeric: number
}

export interface UseGroupedNumberResult {
  locale: string
  separators: NumberSeparators
  /** Attach to the `<input>` so the caret can be restored after re-grouping. */
  inputRef: React.RefObject<HTMLInputElement | null>
  /** Format a number for display (empty string for non-finite values). */
  format: (value: number) => string
  /** Parse a displayed string back to a number (NaN when empty/partial). */
  parse: (raw: string) => number
  /** Handle a raw input event: returns what to display and the parsed value. */
  handleChange: (event: React.ChangeEvent<HTMLInputElement>) => GroupedChange
}

/**
 * Keeps a text input showing locale-aware thousands grouping while typing
 * (`630.000` in German, `630,000` in English) without disturbing the caret,
 * and hands the surrounding form plain numbers.
 */
export function useGroupedNumber(maximumFractionDigits: 0 | 2 = 0): UseGroupedNumberResult {
  const locale = useLocale()
  const separators = useMemo(() => getNumberSeparators(locale), [locale])
  const inputRef = useRef<HTMLInputElement | null>(null)
  const previous = useRef('')
  const pendingCaret = useRef<number | null>(null)

  const restoreCaret = useCallback(() => {
    const input = inputRef.current
    if (!input) return
    previous.current = input.value
    const position = pendingCaret.current
    pendingCaret.current = null
    if (position !== null && document.activeElement === input)
      input.setSelectionRange(position, position)
  }, [])
  useLayoutEffect(restoreCaret)

  const format = useCallback(
    (value: number) => formatGroupedValue(value, locale, separators, maximumFractionDigits),
    [locale, separators, maximumFractionDigits]
  )

  const parse = useCallback(
    (raw: string) => parseGroupedNumber(raw, separators, maximumFractionDigits),
    [separators, maximumFractionDigits]
  )

  const handleChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>): GroupedChange => {
      const input = event.target
      const raw = input.value
      const native = event.nativeEvent as InputEvent
      const edit = editGroupedNumber(
        {
          previous: previous.current,
          raw,
          caret: input.selectionStart ?? raw.length,
          // Some paste and autofill events omit data. Only a deletion can
          // safely reuse a matching prefix as the previous grouped number.
          inserted: native.data ?? (native.inputType?.startsWith('delete') ? null : raw),
        },
        locale,
        separators,
        maximumFractionDigits
      )
      pendingCaret.current = edit.caret
      // Deleting just a thousands separator keeps the same rendered value.
      // React may skip that render, but the next Backspace must reach a digit.
      if (edit.display === previous.current) queueMicrotask(restoreCaret)
      return { display: edit.display, numeric: parse(edit.display) }
    },
    [locale, separators, maximumFractionDigits, parse, restoreCaret]
  )

  return { locale, separators, inputRef, format, parse, handleChange }
}
