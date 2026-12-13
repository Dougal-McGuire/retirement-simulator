/** A mobile decimal keypad may have no minus key. Work on the text, so
 * changing the sign cannot round an entry or discard a partial decimal. */
export function changeSign(raw: string, start: number, end: number) {
  const text = raw.trim()
  const digits = text.replace(/^[+−-]/, '')
  const sign = /^[−-]/.test(text) ? '' : '-'
  const display = sign + digits
  // At zero, let the next digit replace the zero but keep the chosen sign.
  if (digits === '0') return { display, start: sign.length, end: display.length }
  const leadingSpaces = raw.length - raw.trimStart().length
  const offset = display.length - text.length - leadingSpaces
  const move = (position: number) =>
    Math.max(sign.length, Math.min(display.length, position + offset))
  return { display, start: move(start), end: move(end) }
}
