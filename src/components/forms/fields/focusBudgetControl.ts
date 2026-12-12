import { focusField } from '@/components/workspace/edit/focusField'

/** Give the whole form the space between the sticky heading and the mode
 * bar. If even the focused field would be out of view, centre that field. */
function editorOffset(control: HTMLElement, panel: HTMLElement) {
  const form = control.closest('.budget-form')
  if (!form) return
  const header = form.closest('.ws-group')?.querySelector('.ws-group-heading')
  const inset = (header?.getBoundingClientRect().height ?? 0) + 8
  const available = panel.clientHeight - inset - 8
  const rect = form.getBoundingClientRect()
  const field = control.getBoundingClientRect()
  if (field.bottom - rect.top > available) return
  const add = form.closest('.ws-flows-composer')?.closest('.budget')?.getBoundingClientRect()
  const start = add && rect.bottom - add.top <= available ? add.top : rect.top
  return field.top - start + inset
}

/** Wait for the new row or message to mount. Within the workspace scroll
 * only the controls, never the chart alongside them. The wizard scrolls as
 * one document, between its pinned preview and bottom navigation. */
export function focusBudgetControl(id: string, flash = false) {
  requestAnimationFrame(() => {
    const control = document.getElementById(id)
    if (!control) return
    const panel = control.closest<HTMLElement>('.ws-panel-body')
    if (panel) {
      focusField(id, panel, { flash, offset: editorOffset(control, panel) })
    } else {
      control.focus({ preventScroll: true })
      control.scrollIntoView({ block: 'center', behavior: 'instant' })
    }
  })
}
