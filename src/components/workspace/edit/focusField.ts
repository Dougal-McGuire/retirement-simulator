const FOCUSABLE_INSIDE = '[role="slider"], input, select, button, textarea'

/** In landscape the section heading scrolls away with the fields. */
export function stickyHeadingHeight(control: Element): number {
  const heading = control.closest('.ws-group')?.querySelector('.ws-group-heading')
  return heading && getComputedStyle(heading).position === 'sticky'
    ? heading.getBoundingClientRect().height
    : 0
}

/** A rotation, the appearance of Save, or a narrower column may hide a
 * focused field. Move only the column, leaving focus and selection intact. */
export function revealFocusedField(body: HTMLElement) {
  const target = document.activeElement
  if (!target || !body.contains(target) || !target.closest('.ws-group-body')) return
  const panel = body.getBoundingClientRect()
  if (!panel.height) return
  const top = panel.top + stickyHeadingHeight(target)
  const bottom = panel.bottom
  const inset = 6
  // Save can appear a frame after the first edit. The thumb alone may
  // still fit while the step buttons and saved value drop below the bar.
  const age = target.closest('.ws-retirement-slider')?.getBoundingClientRect()
  const field = age && age.height <= bottom - top - inset * 2 ? age : target.getBoundingClientRect()
  const warning =
    target.closest('.ws-slider-heading')?.querySelector('.ws-exact-error') ??
    target.parentElement?.parentElement?.querySelector(':scope > .ws-number-correction') ??
    target.closest('.budget-field')?.querySelector('[role="alert"]')
  const end = Math.max(field.bottom, warning?.getBoundingClientRect().bottom ?? field.bottom)
  // On short phones two 44px controls and the gap can leave only 4px.
  // Share that space between the focus ring and the correction button.
  const space = (bottom - top - (end - field.top)) / 2
  const margin = Math.min(inset, Math.max(0, space))
  if (field.top >= top + margin && end <= bottom - margin) return
  body.scrollTop += field.top - top - Math.max(0, space)
}

function isFocusable(el: HTMLElement): boolean {
  if (el.matches('input, select, textarea, button, a[href], [role="slider"]')) return true
  const tabIndex = el.getAttribute('tabindex')
  return tabIndex !== null && Number(tabIndex) >= 0
}

/**
 * The field's wrapper: the nearest ancestor that also holds its label, or one
 * that declares itself the wrapper (`data-field-wrapper`, e.g. a list row
 * whose controls are labelled by aria-label).
 */
function fieldWrapper(el: HTMLElement, body: HTMLElement): HTMLElement {
  let node: HTMLElement | null = el
  while (node && node !== body) {
    if (node !== el && node.hasAttribute('data-field-wrapper')) return node
    if (node !== el && node.querySelector('label')) return node
    node = node.parentElement
  }
  return el
}

const flashTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()

/**
 * Focuses a field inside the edit panel body after a deep link:
 *
 * 1. resolves `#fieldId` within `body`;
 * 2. opens any ancestor `<details>`;
 * 3. focuses it, or the first slider thumb / input / select / button inside
 *    it (`WizardSliderField` puts the id on the Radix Slider root);
 * 4. scrolls it to about a third of the panel height by setting the scroll
 *    container's `scrollTop` (the body, or the whole panel on short
 *    viewports) — never `scrollIntoView`, which would also scroll the window;
 * 5. flashes the field's wrapper (`data-flash`) for 1.2 s.
 *
 * Returns false when the field does not exist (e.g. glide-path sliders while
 * the glide path is off); the caller then focuses the panel title.
 */
export function focusField(
  fieldId: string,
  body: HTMLElement,
  options: { flash?: boolean; offset?: number } = {}
): boolean {
  const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(fieldId) : fieldId
  const el = body.querySelector<HTMLElement>(`#${escaped}`)
  if (!el) return false

  for (let node = el.parentElement; node && node !== body; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement && !node.open) node.open = true
  }

  const target = isFocusable(el) ? el : (el.querySelector<HTMLElement>(FOCUSABLE_INSIDE) ?? el)
  target.focus({ preventScroll: true })

  // The body scrolls on its own, except on short viewports where the whole
  // panel does (header and footer scroll along; see ws-page.css).
  const scroller =
    body.scrollHeight > body.clientHeight + 1
      ? body
      : (body.closest<HTMLElement>('.ws-panel') ?? body)
  const offset =
    el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
  scroller.scrollTop = Math.max(0, offset - (options.offset ?? scroller.clientHeight / 3))

  if (target.matches('[aria-invalid=true]')) revealFocusedField(body)
  if (options.flash === false) return true
  const wrapper = fieldWrapper(el, body)
  const previous = flashTimers.get(wrapper)
  if (previous) clearTimeout(previous)
  wrapper.setAttribute('data-flash', 'true')
  flashTimers.set(
    wrapper,
    setTimeout(() => {
      wrapper.removeAttribute('data-flash')
      flashTimers.delete(wrapper)
    }, 1200)
  )
  return true
}
