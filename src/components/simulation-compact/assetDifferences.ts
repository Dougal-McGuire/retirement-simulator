/** The draft may cover different ages from the saved plan. A missing year
 * is not a zero balance. Subtract the whole euros shown in the table so
 * the signed amount agrees with the comparison down to the last euro. */
export function assetDifferences(
  ages: readonly number[],
  current: readonly number[],
  savedAges: readonly number[],
  savedMedians: readonly number[]
) {
  const savedByAge = new Map(savedAges.map((age, i) => [age, savedMedians[i]]))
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

export type AssetDifferences = ReturnType<typeof assetDifferences>
