import { ageTargets } from '../ageTargets'
const settings = { budgetOverride: null, probability: '90', endOverride: null, maxOverride: null }
const plan = { currentAge: 59, endAge: 61, monthlyBudget: 62900 / 12 }

it('keeps the original annual total and an explicitly entered amount distinct even when displayed identically', () => {
  const original = ageTargets(settings, plan, 'de').budget
  expect(original).toMatchObject({
    raw: '5241,67',
    value: 62900 / 12,
    yearly: 62900,
    rounded: true,
  })
  const exact = ageTargets(
    { ...settings, budgetOverride: { text: '5241,67', locale: 'de' } },
    plan,
    'en'
  ).budget
  expect(exact).toMatchObject({ raw: '5241.67', value: 5241.67, yearly: 62900.04, rounded: false })
})

it.each([
  [2530, 30360],
  [0, 0],
  [2381.02, 28572.24],
  [100.1 + 0.2, 1203.6],
])('does not warn about ordinary cents or binary noise at %d', (monthlyBudget, yearly) => {
  const input = ageTargets(settings, { ...plan, monthlyBudget }, 'en').budget
  expect(input).toMatchObject({ yearly, rounded: false })
})
