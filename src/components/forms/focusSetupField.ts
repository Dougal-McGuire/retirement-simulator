/** A rejected field and its fix are one choice. Keep both in the strip
 * between the phone preview and the action bar, including in landscape. */
export function focusSetupField(field: HTMLElement) {
  field.focus({ preventScroll: true })
  const setup = field.closest('.setup-main')
  const box = field.getBoundingClientRect()
  const preview = setup?.querySelector<HTMLElement>('.setup-live')
  const top =
    preview &&
    getComputedStyle(preview).position === 'sticky' &&
    preview.getBoundingClientRect().left < box.right
      ? preview.offsetHeight
      : 0
  const actions = setup?.querySelector<HTMLElement>('.theme-wizard-actions')
  const bottom = window.innerHeight - (actions?.offsetHeight ?? 0)
  const label = field instanceof HTMLInputElement && field.labels?.[0]
  const correction = field
    .getAttribute('aria-describedby')
    ?.split(' ')
    .map((id) => document.getElementById(id)?.closest('.ws-number-correction'))
    .find(Boolean)
  const first = label ? Math.min(box.top, label.getBoundingClientRect().top) : box.top
  const last = correction
    ? Math.max(box.bottom, correction.getBoundingClientRect().bottom)
    : box.bottom

  // Keep the input itself in view even with several messages on one row.
  const distance = Math.min(first - top - 8, Math.max(0, last + 8 - bottom))
  if (Math.abs(distance) > 1) window.scrollBy({ top: distance, behavior: 'instant' })
}
