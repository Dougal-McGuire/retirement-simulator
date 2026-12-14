import { yearForAge } from '@/lib/simulation/cashFlows'

/** In a plan comparison the same age can fall in different calendar
 * years. Only date observations that exist in the plan's own timeline. */
export function calendarAt(ages: readonly number[], age: number) {
  if (!ages.length || age < ages[0] || age > ages[ages.length - 1]) return null
  return yearForAge(age, ages[0])
}

export function ComparisonYear({ year }: { year: number | null }) {
  return year === null ? null : (
    <time className="compare-calendar" dateTime={String(year)}>
      {year}
    </time>
  )
}
