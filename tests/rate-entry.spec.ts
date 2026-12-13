import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  waitForResults,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

const field = (page: Page, key: string) => page.locator('#editor-' + key)
const value = async (page: Page, key: string) => (await readPersistedState(page))?.working?.[key]
async function typeRate(page: Page, key: string, raw: string) {
  const input = field(page, key)
  await input.fill('')
  await input.pressSequentially(raw)
  await input.press('Enter')
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  return input
}

test('German savings growth keeps the comma, accepts pasted percentages and survives saving and reloading', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const key = 'annualSavingsGrowthRate'
  const input = await typeRate(page, key, '1,5')
  await expect.poll(() => value(page, key)).toBeCloseTo(0.015, 10)
  await expect(input).toHaveValue('1,5')
  await input.fill('−2.375 %')
  await input.press('Enter')
  await expect.poll(() => value(page, key)).toBeCloseTo(-0.02375, 10)
  await expect(input).toHaveValue('-2,375')
  await page.getByTestId('command-save').click()
  await expect
    .poll(async () => (await readPersistedState(page))?.storedPlan?.[key])
    .toBeCloseTo(-0.02375, 10)
  // The URL reopens the group on reload. A click while the hash is
  // being restored could close the very panel we want to inspect.
  await expect(page).toHaveURL(/#result:savings$/)
  await page.reload()
  await waitForResults(page)
  await expect(page.getByTestId('edit-savings')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#plan-editor-income')).toBeVisible()
  await expect(input).toHaveValue('-2,375')
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('tax percentages retain the entered precision and use the correct plan units', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'market')
  const tax = page.getByTestId('tax-block')
  await tax.locator('summary').first().click()
  const gains = await typeRate(page, 'capitalGainsTax', '2,6')
  await expect.poll(() => value(page, 'capitalGainsTax')).toBeCloseTo(2.6, 10)
  await expect(gains).toHaveValue('2,6')
  await gains.fill('26.375 %')
  await gains.blur()
  await expect(tax.locator('summary').first()).toContainText('26,375')
  await expect(gains).toHaveValue('26,375')
  await tax.locator('details summary').click()
  const rate = await typeRate(page, 'pensionTaxRate', '21.75')
  await expect(rate).toHaveValue('21,75')
  const share = await typeRate(page, 'pensionTaxablePortion', '7,8')
  await expect(share).toHaveValue('7,8')
  await page.getByTestId('command-save').click()
  await expect
    .poll(async () => (await readPersistedState(page))?.storedPlan?.pensionTaxRate)
    .toBeCloseTo(0.2175, 10)
  const saved = (await readPersistedState(page))!.storedPlan!
  expect(saved.pensionTaxablePortion).toBeCloseTo(0.078, 10)
  expect(saved.capitalGainsTax).toBe(26.375)
  await expect(page).toHaveURL(/#result:market$/)
  await page.reload()
  await waitForResults(page)
  await expect(page.getByTestId('edit-market')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#plan-editor-market')).toBeVisible()
  if (!(await gains.isVisible())) await tax.locator('summary').first().click()
  if (!(await rate.isVisible())) await tax.locator('details summary').click()
  await expect(gains).toHaveValue('26,375')
  await expect(share).toHaveValue('7,8')
  await expect(rate).toHaveValue('21,75')
  await expectNoHorizontalOverflow(page)
})

test('bond return and volatility keep precise percentages, including a negative return on a small phone', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page)
  await openPanel(page, 'market')
  const block = page.getByTestId('glide-path-block')
  const toggle = page.getByTestId('glide-path-toggle')
  if ((await toggle.getAttribute('aria-checked')) === 'false') await toggle.click()
  await block.locator('details summary').click()
  const income = await typeRate(page, 'bondReturn', '-1.125')
  await expect(income).toHaveValue('-1.125')
  const risk = await typeRate(page, 'bondVolatility', '6,375')
  await expect(risk).toHaveValue('6.375')
  await risk.fill('30.01%')
  await risk.press('Enter')
  await expect(risk).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => value(page, 'bondVolatility')).toBeCloseTo(0.06375, 10)
  await risk.press('Escape')
  await expect(risk).toHaveValue('6.375')
  await expect.poll(() => value(page, 'bondReturn')).toBeCloseTo(-0.01125, 10)
  await expectNoHorizontalOverflow(page)
})

test('a pasted mixed separator is refused and Undo returns to the precise previous growth', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'savings')
  const key = 'annualSavingsGrowthRate'
  const input = await typeRate(page, key, '2.375')
  await input.fill('1,2.5%')
  await input.blur()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toHaveValue('1,2.5%')
  await expect.poll(() => value(page, key)).toBeCloseTo(0.02375, 10)
  await page.getByTestId('editor-annualSavingsGrowthRate-revert').click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('2.375')
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  await input.fill('0.01')
  await input.press('Escape')
  await expect(input).toHaveValue('2.375')
  await expect.poll(() => value(page, key)).toBeCloseTo(0.02375, 10)
})

test('the setup wizard accepts the same separators and preserves the exact rate between steps', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await page.goto('/en/setup')
  const preview = page.getByTestId('wizard-live-result')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/, { timeout: 30000 })
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await next.click()
  const growth = page.locator('#annualSavingsGrowthRate')
  await growth.fill('')
  await growth.pressSequentially('1,5')
  await growth.blur()
  await expect(growth).toHaveValue('1.5')
  await growth.fill('−2.375 %')
  await growth.blur()
  await next.click()
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Assets & Income/ })
    .click()
  await expect(growth).toHaveValue('-2.375')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/, { timeout: 30000 })
})
