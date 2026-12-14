import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

test('setup shows the same budget check for the current sample, full run and active plan', async ({
  page,
}) => {
  test.slow()
  const { preview, overview } = await setup(page, 'de', 1194, 834)
  const id = (k: string) => page.getByTestId(k)
  const entry = id('setup-budget')
  await expect(entry).toBeInViewport({ ratio: 1 })
  await expect(entry).toHaveAccessibleName(
    /^Budget jedes Jahr gedeckt 3,7.*11 von 300.*5\.241,67.*heute/
  )
  await expect(id('wizard-live-success')).toHaveText('90 %')
  const before = await readPersistedState(page)
  const chart = preview.getByRole('slider')
  await chart.press('End')
  await entry.press('Enter')
  const dialog = id('strategy-breakdown')
  await expect(dialog.getByRole('heading').first()).toBeFocused()
  await expect(id('breakdown-rule')).toHaveCount(0)
  await expect(id('breakdown-change')).toHaveCount(0)
  await expect(id('breakdown-status')).toContainText('Startbudget')
  await expect(id('breakdown-success')).toContainText('270 von 300')
  await expect(id('breakdown-budget')).toContainText('11 von 300')
  await expect(id('breakdown-explanation')).toContainText('259')
  await id('breakdown-views').getByRole('radio').last().tap()
  await id('breakdown-age').selectOption('78')
  await expect(id('breakdown-met')).toContainText('von 300')
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  await expect(chart).toHaveAttribute('aria-valuenow', '90')
  await id('setup-preview-size').getByRole('radio').last().tap()
  await expect(preview).toHaveAttribute('data-calculated-runs', '500')
  await expect(entry).toHaveAccessibleName(/^Budget jedes Jahr gedeckt 3,8.*19 von 500/)
  await id('setup-euro').getByRole('radio').last().tap()
  await entry.tap()
  await expect(id('breakdown-budget')).toContainText('19 von 500')
  await expect(id('breakdown-explanation')).toContainText('436')
  await id('breakdown-close').tap()
  await expect(entry).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
  await overview.tap()
  await expect(id('result-budget')).toContainText('19 von 500')
})

test('the phone shows a personal minimum without having to unfold the chart', async ({ page }) => {
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    for (const params of [data.state.params, data.state.plans[0].params])
      params.lifestyleFloorMonthlyReal = 2500
    localStorage.setItem(key, JSON.stringify(data))
  })
  const { preview, current } = await setup(page, 'en', 320, 740)
  const entry = preview.getByTestId('setup-budget')
  await expect(preview).toHaveAttribute('data-expanded', 'false')
  await expect(entry).toBeInViewport({ ratio: 1 })
  await expect(entry).toHaveAccessibleName(
    /^Minimum met 88\.7% 266 of 300.*2,500.*Every year in retirement/
  )
  const box = (await entry.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  const label = entry.locator('strong:visible')
  await expect(label).toHaveText('Minimum met')
  expect(await label.evaluate((el) => el.getClientRects().length)).toBe(1)
  expect(box.height).toBeLessThan(50)
  await entry.tap()
  await expect(page.getByTestId('breakdown-status')).toContainText('Your monthly minimum')
  await expect(page.getByTestId('breakdown-explanation')).toContainText('5')
  await page.getByTestId('breakdown-views').getByRole('radio').last().tap()
  await expect(page.getByTestId('budget-years')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('breakdown-close').tap()
  await expect(entry).toBeFocused()
  await expect(preview).toHaveAttribute('data-expanded', 'false')
  await current.fill('12')
  await current.blur()
  await expect(preview).toHaveAttribute('data-success-rate', '')
  await expect(entry).toHaveCount(0)
})

test('the preview budget uses the available historical start years', async ({ page }) => {
  test.slow()
  await gotoWorkspace(page)
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await expect(page.getByTestId('market-model-historical-notice')).toBeVisible()
  const { preview } = await setup(page, 'en', 768, 1024)
  const entry = preview.getByTestId('setup-budget')
  await expect(entry).toHaveAccessibleName(/Budget met every year.*12\.8%.*16 of 125/)
  await entry.tap()
  await expect(page.getByTestId('breakdown-success')).toContainText('123 of 125')
  await expect(page.getByTestId('breakdown-explanation')).toContainText('107')
  await expectNoHorizontalOverflow(page)
})
