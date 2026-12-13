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

const value = async (page: Page, key: string) => (await readPersistedState(page))?.working?.[key]
async function foodAmount(page: Page) {
  const flows = (await value(page, 'cashFlows')) as Array<{ id: string; amount: number }>
  return flows.find((flow) => flow.id === 'food')?.amount
}

test('German monthly minimum accepts a decimal key after automatic grouping, rejects extra digits and never saves a prefix', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'rule')
  const k = 'lifestyleFloorMonthlyReal'
  const f = page.locator('#planner-' + k)
  await f.fill('')
  await f.pressSequentially('4200.75')
  await f.press('Enter')
  await expect(f).toHaveValue('4.200,75')
  await expect.poll(() => value(page, k)).toBe(4200.75)
  await f.fill('€4,300.70')
  await f.press('Enter')
  await expect(f).toHaveValue('4.300,7')
  await expect.poll(() => value(page, k)).toBe(4300.7)
  await f.fill('')
  await f.pressSequentially('4200,759')
  await f.press('Enter')
  await expect(f).toHaveAttribute('aria-invalid', 'true')
  await expect(f).toHaveValue('4.200,759')
  await expect.poll(() => value(page, k)).toBe(4300.7)
  await page.getByTestId('command-save').click()
  await expect(f).toBeFocused()
  expect((await readPersistedState(page))?.storedPlan?.[k]).toBe(0)
  await f.press('Escape')
  await expect(f).toHaveValue('4.300,7')
  await page.getByTestId('command-save').click()
  await expect.poll(async () => (await readPersistedState(page))?.storedPlan?.[k]).toBe(4300.7)
  await page.reload()
  await waitForResults(page)
  await expect(f).toHaveValue('4.300,7')
})

test('the comparison tests the pasted amount in euros, refuses an ambiguous value and adopts only that amount', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-compare').click()
  await page.getByTestId('strategy-compare-budget').click()
  const f = page.getByTestId('strategy-budget-target')
  const table = page.getByTestId('strategy-compare-table')
  const adopt = page.getByTestId('strategy-budget-adopt')
  await f.fill('4.200,75 €')
  await f.press('Enter')
  await expect(f).toHaveValue('4,200.75')
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await expect(adopt).toContainText('4,200.75')
  const results = await table.locator('tbody').innerText()
  for (const raw of ['1.2.3', '1.200', '1e3', '€4,200.759', '−750']) {
    await f.fill(raw)
    await f.press('Enter')
    await expect(f).toHaveAttribute('aria-invalid', 'true')
    await expect(f).toBeFocused()
    await expect(f).toHaveAccessibleDescription(/€|amount/)
    expect(await table.locator('tbody').innerText()).toBe(results)
    await f.press('Escape')
    await expect(f).toHaveValue('4,200.75')
  }
  await f.fill('')
  await f.pressSequentially('4310,75')
  await f.press('Enter')
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await expect(adopt).toContainText('4,310.75')
  expect((await readPersistedState(page))?.draft).toBeNull()
  await adopt.click()
  await expect.poll(() => value(page, 'lifestyleFloorMonthlyReal')).toBe(4310.75)
  await expectNoHorizontalOverflow(page)
})

test('whole-euro savings refuse stray text, cents and a negative sign without changing other inputs', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const f = page.locator('#editor-annualSavings')
  const initial = await readPersistedState(page)
  for (const raw of ['123.45', '123,45', '12e3', '1.2.3', '−750', '1,250', '500 € 13']) {
    await f.fill(raw)
    await f.press('Enter')
    await expect(f).toHaveAttribute('aria-invalid', 'true')
    expect(await readPersistedState(page)).toEqual(initial)
    await f.press('Escape')
    await expect(f).toHaveValue('48.000')
  }
  for (const raw of ['€1,234.00', '1.234,00 €', '1.234', '1\u202f234']) {
    await f.fill(raw)
    await f.press('Enter')
    await expect(f).toHaveValue('1.234')
    await expect.poll(() => value(page, 'annualSavings')).toBe(1234)
  }
  await expectNoHorizontalOverflow(page)
})

test('backspacing and replacing digits in a grouped value keeps the caret on the edited number', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'savings')
  const f = page.locator('#editor-currentAssets')
  await f.fill('')
  await f.pressSequentially('9876543')
  await expect(f).toHaveValue('9,876,543')
  await f.press('Backspace')
  await expect(f).toHaveValue('987,654')
  await f.evaluate((input: HTMLInputElement) => input.setSelectionRange(1, 2))
  await f.press('3')
  await expect(f).toHaveValue('937,654')
  expect(await f.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(2)
  await f.evaluate((input: HTMLInputElement) => input.setSelectionRange(4, 4))
  await f.press('Backspace')
  await expect(f).toHaveValue('937,654')
  await expect.poll(() => f.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(3)
  await f.press('Backspace')
  await expect(f).toHaveValue('93,654')
  await f.press('Enter')
  await expect.poll(() => value(page, 'currentAssets')).toBe(93654)
})

test('quick edits and full expense forms both preserve the old payment when an amount is malformed', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const panel = await openPanel(page, 'flows')
  const row = panel.getByTestId('cashflow-row-food')
  await row.getByRole('button', { name: /Betrag.*Lebensmittel/ }).click()
  const amount = row.getByRole('textbox', { name: /Lebensmittel/ })
  await amount.fill('€1,350.75')
  await amount.press('Enter')
  await expect(amount).toHaveAttribute('aria-invalid', 'true')
  expect(await foodAmount(page)).toBe(1200)
  await amount.fill('€1,350.00')
  await amount.press('Enter')
  await expect.poll(() => foodAmount(page)).toBe(1350)
  await row.locator('[data-row-action=edit]').click()
  const full = panel.locator('#cashflow-amount-food')
  await full.fill('12e3')
  await panel.getByTestId('cashflow-save-food').click()
  await expect(full).toBeFocused()
  await expect(full).toHaveValue('12e3')
  expect(await foodAmount(page)).toBe(1350)
  await full.fill('1.400,00 €')
  await panel.getByTestId('cashflow-save-food').click()
  await expect.poll(() => foodAmount(page)).toBe(1400)
  await expectNoHorizontalOverflow(page)
})

test('unsubmitted budgets stay separate from the last test and keep the phone controls in place', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-compare').click()
  const back = page.getByTestId('strategy-compare-budget')
  await back.click()
  const input = page.getByTestId('strategy-budget-target')
  const table = page.getByTestId('strategy-compare-table')
  const adopt = page.getByTestId('strategy-budget-adopt')
  const reset = page.getByTestId('strategy-budget-reset')
  await input.fill('4200,75')
  await input.press('Enter')
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await expect(adopt).toContainText('4.200,75')
  const original = await table.locator('tbody').innerText()
  const aligned = async () => {
    const [field, button] = await Promise.all([input.boundingBox(), back.boundingBox()])
    expect(Math.abs(field!.y - button!.y)).toBeLessThan(3)
  }
  await aligned()
  await input.fill('4300')
  await expect(adopt).toBeHidden()
  await expect(input).toHaveAccessibleDescription(/Noch nicht geprüft.*4\.200,75/)
  await expect(reset).toHaveAccessibleName(/4\.200,75/)
  await input.fill('1.2.3')
  await input.press('Enter')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await aligned()
  await expect(adopt).toBeHidden()
  await expect(input).toHaveAccessibleDescription(/Nachkommastellen.*4\.200,75/)
  expect(await table.locator('tbody').innerText()).toBe(original)
  await back.click()
  await back.click()
  await expect(input).toHaveValue('1.2.3')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(adopt).toBeHidden()
  await reset.click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('4.200,75')
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  await expect(adopt).toContainText('4.200,75')
  await input.fill('4350')
  await input.press('Escape')
  await expect(input).toHaveValue('4.200,75')
  await expect(adopt).toBeVisible()
  await expect(reset).toHaveAccessibleName('Planwert wiederherstellen')
  await reset.click()
  await expect(input).toHaveValue('5.241,67')
  await expect(adopt).toBeHidden()
  await expectNoHorizontalOverflow(page)
  expect((await readPersistedState(page))?.draft).toBeNull()
})
