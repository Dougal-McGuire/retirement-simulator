import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

test('the retirement year, exact age, slider and saved age move together', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const entry = page.locator('#editor-retirementAge-input')
  const select = page.getByTestId('editor-retirementAge-year')
  const track = page.locator('#editor-retirementAge').getByRole('slider')
  const restore = page.getByTestId('editor-retirementAge-restore')
  const year = await page.evaluate(() => new Date().getFullYear())
  await expect(select).toHaveAccessibleName('Ruhestand ab Jahr')
  await expect(select).toHaveValue(String(year + 5))
  await expect(select.locator('option:checked')).toHaveText(`${year + 5} · Alter 60`)
  const top = (await track.boundingBox())!.y
  await select.selectOption(String(year + 12))
  await expect(entry).toHaveValue('67')
  await expect(track).toHaveAttribute('aria-valuenow', '67')
  await expect(restore).toContainText('60')
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  expect((await readPersistedState(page))?.working?.retirementAge).toBe(67)
  expect((await track.boundingBox())!.y).toBeCloseTo(top, 0)
  await page.getByTestId('editor-retirementAge-decrease').tap()
  await expect(select).toHaveValue(String(year + 11))
  await entry.fill('73')
  await expect(select).toHaveValue(String(year + 18))
  await entry.press('Escape')
  await expect(select).toHaveValue(String(year + 11))
  await restore.tap()
  await expect(track).toBeFocused()
  await expect(select).toHaveValue(String(year + 5))
  expect((await readPersistedState(page))?.draft).toBeNull()
  await expectNoHorizontalOverflow(page)
})

test('changing current age remaps available years and lets the reader correct a past or rejected age', async ({
  page,
}) => {
  const { current, ageEnd, preview, steps } = await setup(page, 'en', 320, 740)
  const select = page.getByTestId('retirementAge-year')
  const entry = page.locator('#retirementAge-input')
  const years = select.locator('option:enabled')
  const year = await page.evaluate(() => new Date().getFullYear())
  await expect(select).toHaveAccessibleName('Retirement year')
  const area = await select.boundingBox()
  expect(area!.height).toBeGreaterThanOrEqual(44)
  expect(area!.width).toBeGreaterThanOrEqual(44)
  await current.fill('63')
  await current.blur()
  await expect(select.locator('option:checked')).toBeDisabled()
  await expect(years.first()).toHaveText(`${year + 1} · Age 64`)
  await expect(years.last()).toHaveText(`${year + 26} · Age 89`)
  await entry.fill('61')
  await entry.blur()
  const warning = page.locator('#retirementAge-error')
  await expect(warning).toBeVisible()
  await select.selectOption(String(year + 2))
  await expect(entry).toHaveValue('65')
  await expect(warning).not.toBeVisible()
  await expect(preview).toHaveAttribute('data-success-rate', /\d/)
  await ageEnd.fill('110')
  await ageEnd.blur()
  await expect(years.last()).toHaveText(`${year + 37} · Age 100`)
  await steps.nth(1).tap()
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  await steps.first().tap()
  await expect(select).toHaveValue(String(year + 2))
  await expectNoHorizontalOverflow(page)
})
