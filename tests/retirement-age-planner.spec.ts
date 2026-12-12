import { expect, gotoWorkspace, test } from './helpers/workspace'

test('compares retirement ages and clears outdated results when a target changes', async ({
  page,
}) => {
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-age').click()
  const planner = page.getByTestId('retirement-age-planner')
  const budget = planner.getByRole('spinbutton', { name: 'Living costs (€/month)' })
  await budget.fill('0')
  await planner.getByRole('button', { name: 'Compare ages' }).click()
  await expect(planner.getByRole('table')).toBeVisible({ timeout: 30000 })
  await expect(planner.getByRole('status')).toContainText('Earliest age')
  await expect(planner.getByRole('columnheader', { name: 'Affordable per month' })).toBeVisible()
  const precision = planner.getByRole('combobox', { name: 'Calculation' })
  await precision.selectOption('final')
  await expect(planner.getByRole('table')).toHaveCount(0)
  await planner.getByRole('spinbutton', { name: 'Latest age to compare' }).fill('67')
  await budget.fill('100000000')
  await expect(planner.getByRole('table')).toHaveCount(0)
  await planner.getByRole('button', { name: 'Compare ages' }).click()
  await expect(planner.getByRole('status')).toContainText('No age', { timeout: 30000 })
  await expect(planner).toContainText('Detailed comparison on 5,000 shared market paths')
})

test('opening the age comparison gives a first answer and keeps the selected age in context', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-age').click()
  const planner = page.getByTestId('retirement-age-planner')
  const select = planner.getByRole('combobox', { name: 'Berechnung' })
  const selectedFits = await select.evaluate((element: HTMLSelectElement) => {
    const option = element.selectedOptions[0]
    const range = document.createElement('span')
    range.style.font = getComputedStyle(element).font
    range.style.whiteSpace = 'nowrap'
    range.textContent = option.textContent
    document.body.appendChild(range)
    const fits = range.getBoundingClientRect().width + 32 <= element.getBoundingClientRect().width
    range.remove()
    return fits
  })
  expect(selectedFits).toBe(true)
  await expect(planner.getByRole('table')).toBeVisible({ timeout: 45000 })
  const row = planner.locator('tbody tr[data-earliest]')
  await expect(row).toHaveCount(1)
  await expect(planner.getByTestId('age-result-rate')).toHaveText(
    (await row.locator('td').first().textContent())!
  )
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await planner.getByTestId('age-planner-apply-61').click()
  await expect(planner.getByRole('table')).toBeVisible()
  await expect(planner.getByTestId('age-current')).toContainText('61')
  await expect(page.getByTestId('command-save')).toBeVisible()
  await planner.getByTestId('age-planner-include-income').click()
  await expect(planner.getByRole('table')).toHaveCount(0)
})

test('the comparison fits a small phone and only applies ages the plan can represent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-age').click()
  const planner = page.getByTestId('retirement-age-planner')
  const region = planner.getByRole('region', { name: 'Ruhestandsalter und Monatsbudget' })
  await expect(region).toBeVisible({ timeout: 45000 })
  const choose = page.getByTestId('age-planner-apply-61')
  await expect(choose).toHaveAccessibleName('Ruhestart auf 61 setzen')
  const lines = await choose.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    return range.getClientRects().length
  })
  expect(lines).toBe(1)
  await expect(page.getByTestId('age-planner-apply-55')).toHaveCount(0)
  await expect(page.getByTestId('age-planner-apply-90')).toHaveCount(0)
  expect(
    await region.evaluate((element) => element.scrollWidth - element.clientWidth)
  ).toBeLessThanOrEqual(1)
  const late = page.getByTestId('age-planner-apply-76')
  await late.focus()
  await page.keyboard.press('Enter')
  await expect(planner.getByTestId('age-current')).toContainText('76')
  await expect(planner.getByTestId('age-current').locator(':focus')).toHaveCount(1)
  await page.getByTestId('mode-edit').click()
  const slider = page.locator('#editor-retirementAge [role=slider]')
  await expect(slider).toHaveAttribute('aria-valuenow', '76')
  expect(Number(await slider.getAttribute('aria-valuemax'))).toBeGreaterThanOrEqual(76)
  await page.getByTestId('editor-retirementAge-decrease').click()
  await expect(slider).toHaveAttribute('aria-valuenow', '75')
})
