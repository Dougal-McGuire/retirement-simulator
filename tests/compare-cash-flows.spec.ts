import type { Page } from '@playwright/test'
import {
  chooseOption,
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  test,
} from './helpers/workspace'

async function compareChanges(page: Page) {
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  await view.getByTestId('compare-filter').click()
  return view.getByTestId('compare-inputs')
}

async function editOptions(page: Page, id: string) {
  const panel = await openPanel(page, 'flows')
  await panel.getByTestId(`cashflow-row-${id}`).locator('[data-row-action="edit"]').click()
  await panel.locator(`[aria-controls="cashflow-options-${id}"]`).click()
  return panel
}

test.beforeEach(async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
})

test('a budget reshuffle still names the two changed items when their amounts cancel', async ({
  page,
}) => {
  const panel = await openPanel(page, 'flows')
  for (const [id, label, amount] of [
    ['food', 'Groceries', '1300'],
    ['vacations', 'Vacations', '10800'],
  ]) {
    const row = panel.getByTestId(`cashflow-row-${id}`)
    await row.getByRole('button', { name: new RegExp(`amount.*${label}`, 'i') }).click()
    const value = row.getByRole('textbox', { name: new RegExp(label) })
    await value.fill(amount)
    await value.press('Enter')
    await expect(value).toBeHidden()
  }
  const inputs = await compareChanges(page)
  await expect(inputs.getByTestId('compare-flow-row')).toHaveCount(2)
  const food = inputs.getByRole('row', { name: /^Groceries/ })
  const vacations = inputs.getByRole('row', { name: /^Vacations/ })
  await expect(food).toContainText('€1,300')
  await expect(food).toContainText('€1,200')
  await expect(vacations).toContainText('€10,800')
  await expect(vacations).toContainText('€12,000')
  await expect(inputs.getByTestId('compare-flow-tax')).toHaveCount(0)
})

test('changing only a pension tax mode names the old share and the selected mode in the comparison', async ({
  page,
}) => {
  const panel = await editOptions(page, 'pension-statutory')
  await chooseOption(panel.locator('#cashflow-pension-tax-pension-statutory'), /§ 22 EStG/)
  await panel.getByTestId('cashflow-save-pension-statutory').click()
  const inputs = await compareChanges(page)
  const tax = inputs.getByTestId('compare-flow-tax')
  await expect(tax).toHaveCount(2)
  await expect(tax.filter({ hasText: '§ 22 EStG' })).toHaveCount(1)
  await expect(tax.filter({ hasText: 'Taxable share 90% (plan default)' })).toHaveCount(1)
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await expectNoHorizontalOverflow(page)
    const table = page.locator('.compare-inputs .compare-table')
    await expect
      .poll(() => table.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeLessThanOrEqual(1)
  }
})

test('a pension share override and a fractional growth adjustment both appear at the entered precision', async ({
  page,
}) => {
  const panel = await editOptions(page, 'pension-statutory')
  await panel.locator('#cashflow-taxable-pension-statutory').fill('87.625')
  await panel.getByTestId('cashflow-save-pension-statutory').click()
  await editOptions(page, 'food')
  await panel.locator('#cashflow-growth-food').fill('-2.125')
  await panel.getByTestId('cashflow-save-food').click()
  const inputs = await compareChanges(page)
  await expect(inputs.getByRole('row', { name: /^Groceries/ })).toContainText('-2.125%')
  await expect(inputs.getByTestId('compare-flow-tax').filter({ hasText: '87.625%' })).toHaveCount(1)
  await expectNoHorizontalOverflow(page)
})
