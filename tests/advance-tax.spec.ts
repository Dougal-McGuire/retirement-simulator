import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow, gotoWorkspace, readPersistedState } from './helpers/workspace'

test('the Vorabpauschale is off until a base rate is entered and shows up in the cash flow', async ({
  page,
}) => {
  await gotoWorkspace(page, '/en/simulation#assumptions:market')
  await page.getByTestId('tax-block').locator('summary').first().click()
  const rate = page.locator('#editor-advanceTaxBaseRate')
  await expect(rate).toHaveValue('0')
  await expect(rate).toHaveAccessibleDescription(/base rate for 2026 is 3\.2/)

  await rate.fill('3.2')
  await rate.blur()
  // 630,000 € × 3.2 % × 70 %; 70 % of it less 1,000 € at 26.375 %.
  await expect(rate).toHaveAccessibleDescription(/€14,112 .* €2,342 of tax a year/)
  await expect
    .poll(async () => (await readPersistedState(page))?.working)
    .toMatchObject({ advanceTaxBaseRate: 0.032 })

  await page.getByTestId('section-link-cashflow').click()
  await expect(page.getByTestId('cashflow-advance-tax')).toContainText(/last year’s Vorabpauschale/)

  await rate.fill('12')
  await rate.blur()
  await expect(rate).toHaveAttribute('aria-invalid', 'true')
  await rate.fill('0')
  await rate.blur()
  await expect(page.getByTestId('cashflow-advance-tax')).toHaveCount(0)
})

test('the first sale is one that pays for spending, with its advance tax named', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation#assumptions:market')
  await page.getByTestId('tax-block').locator('summary').first().click()
  const rate = page.locator('#editor-advanceTaxBaseRate')
  await expect(rate).toHaveAccessibleName('Vorabpauschale: Basiszins')
  await rate.fill('3,2')
  await rate.blur()
  await expectNoHorizontalOverflow(page)
  await page.goto('/de/simulation#withdrawal')
  const sale = page.getByTestId('first-sale-tax')
  await sale.scrollIntoViewIfNeeded()
  await expect(sale).toContainText('Davon auf die Vorabpauschale')
  await expect(sale.getByTestId('sale-advance')).toHaveText(/€/)
})
