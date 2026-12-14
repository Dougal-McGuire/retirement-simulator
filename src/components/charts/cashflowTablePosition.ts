/** Keep the same table row in view across the switch between stacked
 * and paired layouts. The diagram can also change height on its next
 * measurement. Prefer a row the reader touched or focused. Otherwise use
 * the one in the middle, only when scrolled into the ledger.
 *
 * A stable callback ref owns the observers for the mounted ledger. */
export function trackCashflowTable(detail: HTMLDivElement | null) {
  if (!detail || typeof ResizeObserver === 'undefined') return
  const table = detail.querySelector<HTMLElement>('.ws-flowtable-wrap')
  if (!table) return
  const offset = () => table.getBoundingClientRect().top - detail.getBoundingClientRect().top
  let width = detail.clientWidth
  let start = offset()
  let selected: HTMLTableRowElement | null = null
  let anchor: { row: HTMLTableRowElement; position: number } | null = null
  const area = () => {
    const root = getComputedStyle(document.documentElement)
    const top = (parseFloat(root.getPropertyValue('--ws-scroll-pad-top')) || 0) + 8
    const bottom =
      window.innerHeight - (parseFloat(root.getPropertyValue('--ws-scroll-pad-bottom')) || 0) - 8
    return { top, bottom }
  }
  const remember = () => {
    // A scroll caused by reflow can arrive before ResizeObserver.
    // Wait for that measurement before replacing the old position.
    if (!width || detail.clientWidth !== width || Math.abs(offset() - start) > 1) return
    const { top, bottom } = area()
    const mid = (top + bottom) / 2
    const bounds = table.getBoundingClientRect()
    anchor = null
    if (bounds.bottom <= top || bounds.top >= bottom || bottom <= top) return
    const pressed = selected?.isConnected ? selected.getBoundingClientRect() : null
    if (selected && pressed && pressed.top >= top && pressed.top < bottom) {
      // Leave room for the first item beneath a newly opened heading.
      anchor = { row: selected, position: Math.min(0.65, (pressed.top - top) / (bottom - top)) }
      return
    }
    if (bounds.top > mid || bounds.bottom < mid || detail.getBoundingClientRect().top >= top) return
    const row = document.elementFromPoint(bounds.left + bounds.width / 2, mid)?.closest('tr')
    if (row && table.contains(row))
      anchor = { row, position: (row.getBoundingClientRect().top - top) / (bottom - top) }
  }
  const select = (event: Event) => {
    selected = event.target instanceof Element ? event.target.closest('tr') : null
    remember()
  }
  const resize = new ResizeObserver(() => {
    const next = offset()
    const changed = width !== detail.clientWidth || Math.abs(next - start) > 1
    width = detail.clientWidth
    start = next
    if (!width) anchor = null
    if (width && changed && anchor?.row.isConnected && anchor.row.offsetHeight) {
      const { top, bottom } = area()
      const y = anchor.row.getBoundingClientRect().top
      const delta = y - top - (bottom - top) * anchor.position
      if (bottom > top && Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' })
    }
    remember()
  })
  resize.observe(detail)
  resize.observe(table)
  table.addEventListener('pointerdown', select)
  table.addEventListener('focusin', select)
  window.addEventListener('scroll', remember, { passive: true })
  return () => {
    resize.disconnect()
    table.removeEventListener('pointerdown', select)
    table.removeEventListener('focusin', select)
    window.removeEventListener('scroll', remember)
  }
}
