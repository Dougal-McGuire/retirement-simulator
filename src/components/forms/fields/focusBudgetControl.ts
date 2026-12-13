import { focusField, stickyHeadingHeight } from '@/components/workspace/edit/focusField'

/** Give the whole form the space between the sticky heading and the mode
 * bar. If even the focused field would be out of view, centre that field. */
function editorOffset(control: HTMLElement, panel: HTMLElement) {
  const form = control.closest('.budget-form')
  if (!form) return
  const inset = stickyHeadingHeight(control) + 8
  const available = panel.clientHeight - inset - 8
  const rect = form.getBoundingClientRect()
  const field = control.getBoundingClientRect()
  if (field.bottom - rect.top > available) return
  const add = form.closest('.ws-flows-composer')?.closest('.budget')?.getBoundingClientRect()
  const start = add && rect.bottom - add.top <= available ? add.top : rect.top
  return field.top - start + inset
}

/** Focus a mounted control. Only scroll the workspace column, never the
 * chart alongside it. The wizard scrolls as a single document. */
export function focusBudgetControlNow(id: string, flash = false) {
  const control = document.getElementById(id)
  if (!control) return
  const panel = control.closest<HTMLElement>('.ws-panel-body')
  if (panel) {
    focusField(id, panel, { flash, offset: editorOffset(control, panel) })
  } else {
    control.focus({ preventScroll: true })
    control.scrollIntoView({ block: 'center', behavior: 'instant' })
  }
}

/** When returning from a dialog or revealing an error, wait for the control
 * to mount. Respect a user who has already moved to another field. */
export function focusBudgetControl(id: string, flash = false) {
  const before = document.activeElement
  requestAnimationFrame(() => {
    const active = document.activeElement
    if (active && active !== before && active.matches('input, textarea, select')) return
    focusBudgetControlNow(id, flash)
  })
}

/** A frequency change can put the newly available dates below Save.
 * Keep the trigger in sight, move only the Inputs column and leave the
 * keyboard where it is. Short screens reveal as much as fits. */
export function revealPaymentAges(frequencyId: string) {
  requestAnimationFrame(() => {
    const trigger = document.getElementById(frequencyId)
    const panel = trigger?.closest<HTMLElement>('.ws-panel-body')
    const choices = trigger?.closest('form')?.querySelector('.budget-payment-ages')
    if (!trigger || !panel || !choices) return
    const frame = panel.getBoundingClientRect()
    const first = trigger.closest('.budget-field') ?? trigger
    const room = first.getBoundingClientRect().top - frame.top - stickyHeadingHeight(first) - 6
    const hidden = choices.getBoundingClientRect().bottom + 6 - frame.bottom
    if (room > 0 && hidden > 0) panel.scrollTop += Math.min(room, hidden)
  })
}
