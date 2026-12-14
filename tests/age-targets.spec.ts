import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

async function openTargets(page: Page, locale = 'en', history = false) {
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  if (history) {
    await openPanel(page, 'market')
    await page.getByTestId('market-model-historical').click()
    await expect(page.getByTestId('market-model-historical-notice')).toContainText(
      '125 start years'
    )
  }
  await page.getByTestId('withdrawal-tab-age').click()
  const planner = page.getByTestId('retirement-age-planner')
  const rows = planner.getByRole('table')
  await expect(rows).toBeVisible({ timeout: 60000 })
  await planner.getByTestId('age-goals').click()
  const fields = planner.getByRole('spinbutton')
  await expect(fields.first()).toBeFocused()
  return {
    planner,
    rows,
    budget: fields.first(),
    goal: fields.nth(1),
    end: fields.nth(2),
    latest: fields.nth(3),
    compare: planner.getByRole('button', {
      name: locale === 'de' ? 'Alter vergleichen' : 'Compare ages',
      exact: true,
    }),
    annual: planner.getByTestId('age-year-budget'),
    needed: planner.getByTestId('age-success-count'),
  }
}

async function changeLanguage(page: Page, choice: 'Deutsch' | 'English') {
  await page.getByTestId('dashboard-tools').click()
  await page.getByRole('dialog').getByRole('button', { name: choice, exact: true }).click()
  await expect(page).toHaveURL(
    choice === 'Deutsch' ? /\/de\/simulation#withdrawal$/ : /\/en\/simulation#withdrawal$/
  )
}

test('German monthly costs accept pasted cents and show the yearly cost and paths needed before running', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { planner, rows, budget, goal, latest, annual, needed, compare } = await openTargets(
    page,
    'de'
  )
  const plan = await readPersistedState(page)
  await budget.fill('4.200,75 €')
  await expect(budget).toHaveAttribute('aria-valuenow', '4200.75')
  await expect(annual).toContainText(/50\.409\s*€/)
  await expect(budget).toHaveAccessibleDescription(/50\.409/)
  await goal.fill('89 %')
  await expect(needed).toContainText('445 von 500')
  await expect(goal).toHaveAccessibleDescription(/445 von 500/)
  const precision = planner.getByRole('combobox', { name: 'Berechnung' })
  await precision.selectOption('final')
  await expect(needed).toContainText('4.450 von 5.000')
  await precision.selectOption('quick')
  await latest.fill('68')
  await expect(rows).toHaveCount(0)
  await compare.click()
  await expect(rows).toBeVisible({ timeout: 60000 })
  const caption = planner.locator('.ws-age-result')
  await expect(caption).toContainText(/4\.200,75\s*€/)
  await expect(caption).toContainText(/89\s*%/)
  await expect(rows.locator('tbody tr')).toHaveCount(14)
  await changeLanguage(page, 'English')
  await expect(budget).toHaveValue('4200.75')
  await expect(caption).toContainText('€4,200.75')
  await expect(needed).toContainText('445 of 500')
  await expect(rows).toBeVisible()
  expect(await readPersistedState(page)).toEqual(plan)
  await expectNoHorizontalOverflow(page)
})

test('an ambiguous amount remains rejected across a language change and can be corrected in place', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  const { planner, budget, annual, rows, compare } = await openTargets(page, 'de')
  await budget.fill('4,200')
  await expect(budget).toHaveAttribute('aria-invalid', 'true')
  await expect(budget).toHaveValue('4,200')
  await expect(annual).toHaveCount(0)
  await compare.click()
  await expect(budget).toBeFocused()
  await expect(budget).toHaveAccessibleDescription(/Euro/)
  await expect(rows).toHaveCount(0)
  await changeLanguage(page, 'English')
  await expect(budget).toHaveValue('4,200')
  await expect(budget).toHaveAttribute('aria-invalid', 'true')
  await expect(rows).toHaveCount(0)
  for (const raw of ['12e3', '1 2', '−750', '4,200.755']) {
    await budget.fill(raw)
    await budget.press('Enter')
    await expect(budget).toHaveValue(raw)
    await expect(budget).toBeFocused()
    await expect(budget).toHaveAttribute('aria-invalid', 'true')
    await expect(planner.getByTestId('age-use-selection')).toHaveCount(0)
  }
  await budget.fill('€4,200.75')
  await expect(annual).toContainText('€50,409')
  await expect(budget).not.toHaveAttribute('aria-invalid', 'true')
  await expectNoHorizontalOverflow(page)
})

test('age and target errors keep the typed text, name the limits, and block a run until corrected', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 680 })
  const { goal, end, latest, needed, rows, compare, planner } = await openTargets(page)
  await goal.fill('9e1')
  await end.fill('')
  await end.pressSequentially('9,5')
  await latest.fill('5e1')
  await expect(goal).toHaveValue('9e1')
  await expect(needed).toHaveCount(0)
  await expect(end).toHaveValue('9,5')
  await expect(end).toHaveAccessibleDescription(/55.*120/)
  await expect(latest).toHaveAttribute('aria-invalid', 'true')
  await compare.click()
  await expect(goal).toBeFocused()
  await expect(goal).toHaveAccessibleDescription(/1.*100/)
  await expect(rows).toHaveCount(0)
  await expect(planner.getByTestId('age-selection')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  for (const raw of ['0', '101', '90.5', '9,5', '']) {
    await goal.fill(raw)
    await expect(goal).toHaveAttribute('aria-invalid', 'true')
  }
  await goal.fill('90')
  await compare.click()
  await expect(end).toBeFocused()
  await end.fill('90')
  await compare.click()
  await expect(latest).toBeFocused()
  await expect(latest).toHaveAccessibleDescription(/55.*90/)
  await latest.fill('90')
  await expect(rows).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('shortening the horizon keeps the chosen upper age until a one-tap correction and follows later changes', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  const { end, latest, budget, rows, planner, compare } = await openTargets(page)
  await budget.fill('5000')
  await latest.fill('87')
  await end.fill('75')
  await expect(latest).toHaveValue('87')
  await expect(latest).toHaveAttribute('aria-valuemax', '75')
  await expect(latest).toHaveAccessibleDescription(/55.*75/)
  await compare.click()
  await expect(latest).toBeFocused()
  const fix = planner.getByTestId('age-use-latest')
  await expect(fix).toHaveText(/75/)
  await fix.click()
  await expect(latest).toHaveValue('75')
  await expect(latest).toBeFocused()
  await expect(fix).toHaveCount(0)
  await expect(budget).toHaveValue('5000')
  await end.fill('')
  await expect(latest).not.toHaveValue(/NaN|^0$/)
  await end.fill('76')
  await expect(latest).toHaveValue('76')
  await compare.click()
  await expect(rows).toBeVisible({ timeout: 60000 })
  await expect(rows.locator('tbody tr')).toHaveCount(22)
  await expectNoHorizontalOverflow(page)
})

test('stepping a budget keeps the cents and Escape restores only the active entry without losing the comparison', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  const { rows, goal, budget, end, latest, annual } = await openTargets(page)
  await budget.fill('4200,75')
  await budget.press('ArrowUp')
  await expect(budget).toHaveValue('4201.75')
  await expect(annual).toContainText('€50,421')
  await budget.press('Escape')
  await expect(budget).toHaveValue('5241.67')
  await expect(rows).toBeVisible()
  await goal.press('ArrowDown')
  await expect(goal).toHaveValue('89')
  await expect(rows).toHaveCount(0)
  await end.press('ArrowUp')
  await expect(latest).toHaveValue('91')
  await end.press('Escape')
  await expect(end).toHaveValue('90')
  await expect(latest).toHaveValue('90')
  await expect(goal).toHaveValue('89')
  await goal.press('ArrowUp')
  await expect(rows).toBeVisible()
  await expect(goal).toBeFocused()
  await expectNoHorizontalOverflow(page)
})

test('a historical trial rounds the required successes up to a whole number of start years', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { goal, needed, planner } = await openTargets(page, 'en', true)
  await expect(needed).toContainText('113 of 125 start years')
  await goal.fill('84')
  await expect(needed).toContainText('105 of 125 start years')
  await expect(planner.getByRole('combobox', { name: 'Calculation' })).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('phone test settings and the correction after Compare include their labels between the pinned bars', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 780 })
  const { planner, budget, goal, compare } = await openTargets(page, 'de')
  const visible = async (position: 'start' | 'error') =>
    planner.evaluate((element, where) => {
      const field = element.querySelectorAll('.ws-age-target')[where === 'start' ? 0 : 1]
      const first = field.querySelector('label')!.getBoundingClientRect()
      const last = (
        where === 'start'
          ? element.querySelector('button[type="submit"]')!
          : field.querySelector('.ws-age-note')!
      ).getBoundingClientRect()
      const style = getComputedStyle(document.documentElement)
      const top = parseFloat(style.getPropertyValue('--ws-scroll-pad-top'))
      const bottom = innerHeight - parseFloat(style.getPropertyValue('--ws-scroll-pad-bottom'))
      return first.top >= top && last.bottom <= bottom
    }, position)
  await expect.poll(() => visible('start')).toBe(true)
  await budget.fill('5000')
  await goal.fill('101')
  await expect(planner.getByRole('status')).toContainText('Prüfe')
  await compare.click()
  await expect(goal).toBeFocused()
  await expect.poll(() => visible('error')).toBe(true)
  await page.setViewportSize({ width: 568, height: 320 })
  await compare.click()
  await expect(goal).toBeFocused()
  await expect.poll(() => visible('error')).toBe(true)
  await goal.fill('94')
  await expect(planner.getByRole('status')).not.toContainText('Prüfe')
  await expectNoHorizontalOverflow(page)
})
