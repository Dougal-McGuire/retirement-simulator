import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow, gotoWorkspace, readPersistedState } from './helpers/workspace'

test('costs come off the return, show in euros and can be taken back', async ({ page }) => {
  await gotoWorkspace(page, '/en/simulation#assumptions:market')
  const pill = page.getByTestId('success-pill')
  await expect(pill).toHaveAttribute('data-value', /^9/)
  const before = Number(await pill.getAttribute('data-value'))
  const costs = page.locator('#editor-annualCostRate')
  await expect(costs).toHaveValue('0')
  await costs.fill('1.5')
  await costs.blur()
  await expect(costs).toHaveAccessibleDescription(/€9,450 a year/)
  await expect
    .poll(async () => Number(await pill.getAttribute('data-value')))
    .toBeLessThan(before - 3)
  await expect(page.getByTestId('command-save')).toBeVisible()
  await expect
    .poll(async () => (await readPersistedState(page))?.working)
    .toMatchObject({ annualCostRate: 0.015 })

  await costs.fill('9')
  await costs.blur()
  await expect(costs).toHaveAttribute('aria-invalid', 'true')
  await costs.fill('0')
  await costs.blur()
  await expect(pill).toHaveAttribute('data-value', String(before))
})

test('setup asks for costs next to the return on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/de/setup?step=market')
  const market = page.getByRole('button', { name: /Markt/ }).first()
  if (await market.isVisible()) await market.click()
  const costs = page.locator('#annualCostRate')
  await expect(costs).toBeVisible()
  await expect(costs).toHaveAccessibleName('Kosten pro Jahr')
  await costs.fill('0,2')
  await costs.blur()
  // 7 % less 0,2 % costs and 2,5 % inflation.
  await expect(page.locator('.setup-real-return strong')).toHaveText(/4,18\s?%/)
  await expectNoHorizontalOverflow(page)
})
