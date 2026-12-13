import type { FanAxisTick, FanGeometry } from './fanGeometry'

/** Leave space for tabular digits, the selection highlight and a small gap.
 * Each age keeps its true position except right at an edge, where we move
 * its label just far enough to keep it inside the card. */
function place({ age, leftPct }: FanAxisTick, width: number, active: boolean) {
  const half = (age >= 100 ? 12 : 8) + (active ? 3 : 0)
  const x = (Number.parseFloat(leftPct) * width) / 100
  const center = Math.min(width - half, Math.max(half, x))
  return { age, active, leftPct, inset: half, start: center - half, end: center + half }
}

/** Draw the regular scale independently of the cursor. Moving it can
 * hide a neighbouring age, but cannot reshuffle unrelated labels. */
export function visibleFanTicks(geometry: FanGeometry, selected: number, width: number) {
  const ticks = geometry.axisTicks
  const active = place({ age: selected, leftPct: geometry.agePct(selected) }, width, true)
  const visible: ReturnType<typeof place>[] = []
  const separate = (a: typeof active, b: typeof active) =>
    a.start >= b.end + 4 || b.start >= a.end + 4
  const priority = (age: number) =>
    age === ticks[0]?.age || age === ticks.at(-1)?.age ? 0 : age % 10 === 0 ? 1 : 2
  for (const item of [...ticks].sort((a, b) => priority(a.age) - priority(b.age))) {
    const tick = place(item, width, false)
    if (visible.every((other) => separate(tick, other))) visible.push(tick)
  }
  return [...visible.filter((tick) => separate(tick, active)), active].sort((a, b) => a.age - b.age)
}
