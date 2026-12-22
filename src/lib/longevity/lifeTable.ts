/**
 * Survivors out of 100,000 births by exact age, 16 to 100: the column l(x) of
 * the period life table 2023/2025 for Germany, rounded to whole persons.
 *
 * Source: Statistisches Bundesamt (Destatis), Statistischer Bericht
 * "Sterbetafeln 2023/2025", published 7 July 2026, tables 12613-b01 (men) and
 * 12613-b02 (women). Reuse is permitted with attribution.
 *
 * A period table freezes today's mortality. People who are alive now will
 * probably live longer than it says, so every share here leans low.
 */
export const LIFE_TABLE_PERIOD = '2023/2025'
export const LIFE_TABLE_URL =
  'https://www.destatis.de/DE/Themen/Gesellschaft-Umwelt/Bevoelkerung/Sterbefaelle-Lebenserwartung/sterbetafel.html'

const FIRST_AGE = 16
export const LAST_TABLE_AGE = 100

const MEN = [
  99483, 99460, 99430, 99394, 99350, 99303, 99259, 99214, 99171, 99130, 99086, 99039, 98990, 98943,
  98895, 98842, 98788, 98730, 98667, 98595, 98519, 98433, 98339, 98241, 98124, 98002, 97870, 97723,
  97564, 97391, 97206, 96994, 96764, 96516, 96241, 95934, 95607, 95233, 94825, 94387, 93900, 93366,
  92777, 92119, 91392, 90583, 89692, 88704, 87621, 86428, 85135, 83748, 82251, 80658, 78945, 77148,
  75222, 73216, 71087, 68836, 66473, 63929, 61316, 58550, 55623, 52492, 49225, 45887, 42386, 38790,
  35045, 31239, 27405, 23534, 19742, 16153, 12894, 9968, 7460, 5415, 3786, 2563, 1679, 1051, 635,
]
const WOMEN = [
  99555, 99539, 99522, 99505, 99486, 99466, 99447, 99428, 99411, 99392, 99375, 99354, 99333, 99311,
  99286, 99261, 99234, 99202, 99169, 99132, 99090, 99043, 98992, 98935, 98869, 98801, 98726, 98645,
  98556, 98460, 98358, 98244, 98114, 97971, 97814, 97642, 97452, 97247, 97019, 96769, 96496, 96191,
  95856, 95483, 95077, 94621, 94114, 93557, 92939, 92247, 91502, 90675, 89787, 88826, 87784, 86655,
  85432, 84094, 82661, 81118, 79433, 77556, 75535, 73320, 70929, 68289, 65438, 62403, 59132, 55597,
  51744, 47609, 43194, 38521, 33773, 28971, 24305, 19848, 15773, 12152, 9059, 6558, 4566, 3062,
  1993,
]

const TABLES = { men: MEN, women: WOMEN }

/** Share of people aged `from` who reach their birthday `to`. */
export function survivalShare(sex: keyof typeof TABLES, from: number, to: number): number {
  const at = (age: number) =>
    TABLES[sex][Math.min(LAST_TABLE_AGE, Math.max(FIRST_AGE, Math.floor(age))) - FIRST_AGE]
  return to <= from ? 1 : at(to) / at(from)
}

export interface Longevity {
  /** The birthday asked about: the first one the plan no longer pays for. */
  birthday: number
  /** People in a hundred who reach it, rounded; 0 means fewer than one. */
  women: number
  men: number
  /** Couples in a hundred (a woman and a man of this age) with at least one alive. */
  either: number
}

/**
 * The age at which, in half of all couples of a woman and a man of this age,
 * at most one is still alive. `null` past the end of the table.
 */
export function firstDeathMedianAge(currentAge: number): number | null {
  for (let age = Math.floor(currentAge) + 1; age <= LAST_TABLE_AGE; age++) {
    if (survivalShare('women', currentAge, age) * survivalShare('men', currentAge, age) < 0.5)
      return age
  }
  return null
}

/**
 * How many people outlive a plan. The plan's last age counts as a full year,
 * so it is outlived on the birthday after it. The table stops at 100; a plan
 * that runs further is measured against that birthday.
 */
export function longevityBeyond(currentAge: number, endAge: number): Longevity | null {
  if (!Number.isFinite(currentAge) || !Number.isFinite(endAge) || endAge < currentAge) return null
  const birthday = Math.min(LAST_TABLE_AGE, endAge + 1)
  if (birthday <= currentAge) return null
  const women = survivalShare('women', currentAge, birthday)
  const men = survivalShare('men', currentAge, birthday)
  const inHundred = (share: number) => Math.round(share * 100)
  return {
    birthday,
    women: inHundred(women),
    men: inHundred(men),
    either: inHundred(1 - (1 - women) * (1 - men)),
  }
}
