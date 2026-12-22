import type { Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  openSection,
  successRate,
  waitForResults,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function trial(page: Page) {
  await openSection(page, 'levers')
  await page.getByTestId('combine-levers').tap()
  const panel = page.getByTestId('combined-impact')
  const age = panel.getByTestId('trial-retirement-age')
  const enabled = panel.getByTestId('combine-laterRetirement')
  const result = panel.getByTestId('combined-outcome')
  const ready = async () => {
    await expect(result).toHaveAttribute('data-rate', /\d/, { timeout: 45000 })
    return result.getAttribute('data-rate')
  }
  await expect(age).toBeVisible()
  await ready()
  return { panel, age, enabled, ready }
}

test('earlier and later retirement trials can be compared on the same draft before applying', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await page.goto('/de')
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  const { panel, age, enabled, ready } = await trial(page)
  const before = await readPersistedState(page)
  const initial = await ready()
  await expect(age).toHaveAccessibleName('Ruhestand für diesen Vergleich')
  await expect(age).toHaveValue('64')
  await expect(age.locator('option').first()).toHaveAttribute('value', '53')
  await expect(age.locator('option').last()).toHaveAttribute('value', '91')
  await age.selectOption('58')
  await expect(enabled).toBeChecked()
  await expect(enabled).toHaveAccessibleName('4 Jahre früher in den Ruhestand')
  await expect(enabled).toHaveAccessibleDescription('Ruhestand mit 62 → 58')
  const earlier = await ready()
  expect(Number(earlier)).toBeLessThan(Number(initial))
  await panel.locator('#choice-laterRetirement').tap()
  await expect(enabled).not.toBeChecked()
  await expect(age).toHaveValue('58')
  await age.selectOption('67')
  await expect(enabled).toBeChecked()
  await expect(enabled).toHaveAccessibleName('5 Jahre später in den Ruhestand')
  expect(Number(await ready())).toBeGreaterThan(Number(initial))
  await age.selectOption('58')
  expect(await ready()).toBe(earlier)
  expect(await readPersistedState(page)).toEqual(before)
  await panel.getByTestId('combine-apply').tap()
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(earlier)
  expect((await readPersistedState(page))?.working).toMatchObject({
    retirementAge: 58,
    annualSavings: 48400,
  })
  await page.getByTestId('combined-applied-toast-undo').tap()
  await expect.poll(() => readPersistedState(page)).toEqual(before)
})
test('using the current age removes only retirement and selecting a new one preserves individual expenses', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/en/simulation')
  const { panel, age, enabled, ready } = await trial(page)
  const before = await readPersistedState(page)
  expect((await age.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await panel.getByTestId('combine-moreSavings').uncheck()
  const spending = panel.getByTestId('spending-changes')
  await spending.locator('summary').tap()
  const food = spending.locator('[data-expense=food] input')
  await food.uncheck()
  await age.selectOption('60')
  await expect(enabled).not.toBeChecked()
  await expect(food).not.toBeChecked()
  await expect(panel.getByTestId('combine-lowerSpending')).toBeChecked()
  await ready()
  await age.selectOption('59')
  await expect(enabled).toHaveAccessibleName('Retire 1 year earlier')
  await ready()
  await expectNoHorizontalOverflow(page)
  await panel.getByTestId('combine-save').tap()
  const changes = page.getByTestId('scenario-plan-changes')
  await expect(changes).toContainText('59')
  await expect(changes).not.toContainText('Groceries')
  await expect(page.locator('#scenario-plan-name')).toHaveValue(/Retire at 59/)
  await page.keyboard.press('Escape')
  await expect(age).toHaveValue('59')
  await page.keyboard.press('Escape')
  await expect(panel).not.toBeVisible()
  expect(await readPersistedState(page)).toEqual(before)
})
