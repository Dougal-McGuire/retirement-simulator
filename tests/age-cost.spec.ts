import type { Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  waitForResults,
} from './helpers/workspace'
test.use({ hasTouch: true })

// Two retirement years of €62,900 leave exactly €10,000. Rounding just the
// monthly display up to the nearest cent would spend eight cents too much.
async function open(page: Page, locale: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const value = JSON.parse(localStorage.getItem(key)!)
    for (const plan of [
      value.state.params,
      ...value.state.plans.map((p: { params: object }) => p.params),
    ])
      Object.assign(plan, {
        currentAge: 59,
        retirementAge: 60,
        endAge: 61,
        annualSavings: 0,
        averageROI: 0,
        roiVolatility: 0,
        averageInflation: 0,
        inflationVolatility: 0,
        currentAssets: 135800,
        legacyTargetReal: 10000,
      })
    localStorage.setItem(key, JSON.stringify(value))
  })
  await page.reload()
  await waitForResults(page)
  await page.getByTestId('withdrawal-tab-age').tap()
  const planner = page.getByTestId('retirement-age-planner')
  const budget = planner.getByRole('spinbutton').first()
  const annual = planner.getByTestId('age-year-budget')
  const caption = planner.locator('.ws-age-result')
  const first = planner.getByTestId('age-jump-earliest')
  const run = planner.locator('button[type="submit"]')
  const reset = planner.getByTestId('age-reset')
  const edit = planner.getByTestId('age-goals')
  await expect(planner.getByRole('table')).toBeVisible({ timeout: 45000 })
  return { budget, annual, first, caption, run, reset, edit }
}

test('the first qualifying age uses the whole plan year until the monthly amount is edited', async ({
  page,
}) => {
  const { budget, annual, first, caption, run, reset, edit } = await open(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  await expect(first).toContainText('60')
  await expect(caption).toContainText(/5\.241,67.*62\.900\s*€/)
  await edit.tap()
  await expect(budget).toHaveValue('5241,67')
  await expect(budget).toHaveAttribute('aria-valuenow', '5241.67')
  await expect(budget).toHaveAccessibleDescription(/62\.900\s*€.*gerundet/)
  await run.tap()
  await expect(first).toContainText('60')
  await edit.tap()
  await budget.fill('5.241,67 €')
  await expect(annual).toContainText(/62\.900,04\s*€/)
  await expect(annual).not.toContainText('gerundet')
  await run.tap()
  await expect(first).toContainText('61')
  await expect(caption).not.toContainText('62.900')
  await reset.tap()
  await expect(first).toContainText('60')
  await expect(annual).toContainText(/62\.900\s*€/)
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
})

test('Escape restores the exact year on a small screen and an explicit cent amount stays exact', async ({
  page,
}) => {
  const { budget, annual, first, caption, run, reset, edit } = await open(page, 'en', 320, 740)
  await expect(caption).toContainText(/5,241\.67.*62,900/)
  await edit.tap()
  await budget.press('ArrowUp')
  await expect(budget).toHaveValue('5242.67')
  await budget.press('Escape')
  await expect(budget).toHaveValue('5241.67')
  await expect(budget).toHaveAccessibleDescription(/€62,900 per year.*rounded/)
  await expect(first).toContainText('60')
  await budget.fill('')
  await budget.fill('5241.67')
  await expect(annual).toContainText('€62,900.04')
  await run.tap()
  await expect(first).toContainText('61')
  await reset.tap()
  await expect(first).toContainText('60')
  await expectNoHorizontalOverflow(page)
})
