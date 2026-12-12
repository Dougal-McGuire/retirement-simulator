/** Compare the displayed whole euros at matching ages. Outside the
 * reference period there is no value, which is distinct from zero. */
export function differencesByAge(
  ages: readonly number[],
  current: readonly number[],
  savedAges: readonly number[],
  referenceValues: readonly number[]
) {
  const savedByAge = new Map(savedAges.map((age, i) => [age, referenceValues[i]]))
  const saved = ages.map((age) => savedByAge.get(age) ?? null)
  let above = 0
  let below = 0
  let peak: number | null = null
  const amounts = saved.map((value, i) => {
    if (value === null) return null
    const amount = Math.round(current[i]) - Math.round(value)
    if (Math.abs(amount) > Math.max(above, below)) peak = ages[i]
    above = Math.max(above, amount)
    below = Math.max(below, -amount)
    return amount
  })
  return { saved, amounts, peak, above, below }
}

export type YearDifferences = ReturnType<typeof differencesByAge>
