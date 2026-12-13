/** Native number fields may silently drop a comma or treat "5e1" as 50.
 * Parse the unmodified text so the editor can keep a refused entry visible. */
export function parseWholeNumber(raw: string): number {
  const text = raw.trim()
  const number = /^\d+$/.test(text) ? Number(text) : NaN
  return Number.isSafeInteger(number) ? number : NaN
}

/** Preserve the year step of a native spinbutton and leave text selection
 * and cursor navigation to the browser. */
export function stepWholeNumber(
  key: string,
  current: number,
  { min, max }: { min?: number; max?: number }
): number | undefined {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return
  const next = current + (key === 'ArrowUp' ? 1 : -1)
  return Math.max(min ?? 0, Math.min(max ?? Number.MAX_SAFE_INTEGER, next))
}
