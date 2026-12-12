import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  test,
} from './helpers/workspace'

test('plans with different timelines line up by age in the chart and its table', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page)
  const fan = page.getByTestId('fan-table')
  const original = fan
    .locator('tbody tr')
    .filter({ hasText: /^58/ })
    .locator('.ws-chart-table-strong')
  const at58 = await original.textContent()
  const at90 = await fan.locator('tbody tr').last().locator('.ws-chart-table-strong').textContent()
  await duplicateActivePlan(page)
  await page.locator('#editor-currentAge').fill('58')
  await page.locator('#editor-currentAge').blur()
  await page.locator('#editor-endAge').fill('82')
  await page.locator('#editor-endAge').blur()
  await expect(fan.locator('tbody tr')).toHaveCount(25)
  const laterAt58 = await original.textContent()
  expect(laterAt58).not.toBe(at58)
  const compare = await enterCompare(page)
  const chart = compare.getByTestId('compare-fan-chart')
  await expect(chart).toBeVisible({ timeout: 30000 })
  await expect(chart.locator('table thead th')).toHaveCount(3, { timeout: 30000 })
  const rows = chart.locator('tbody tr')
  await expect(rows).toHaveCount(36)
  const age58 = rows.filter({ hasText: /^58/ })
  await expect(age58.locator('td').last()).toHaveText(at58!)
  await expect(age58.locator('td').nth(-2)).toHaveText(laterAt58!)
  await expect(rows.first().locator('td').nth(-2)).toHaveText('—')
  await expect(rows.last().locator('td').nth(-2)).toHaveText('—')
  await expect(rows.last().locator('td').last()).toHaveText(at90!)
  await expect(chart).not.toContainText(/NaN|undefined/)
  const plot = chart.getByRole('slider', { name: 'Compare assets by age' })
  await plot.press('End')
  const amounts = chart.getByTestId('compare-year-amount')
  await expect(amounts.first()).toHaveText('—')
  await expect(amounts.last()).toHaveText(at90!)
  await chart.getByRole('combobox', { name: 'Age on chart' }).selectOption('58')
  await expect(amounts.first()).toHaveText(laterAt58!)
  await expect(amounts.last()).toHaveText(at58!)
  // Extending the horizon alone is not eight years of improvement.
  await expect(
    compare.getByText('These plans cover different ages.', { exact: false })
  ).toBeVisible()
  await expect(compare.locator('.compare-delta')).toHaveCount(0)
  const assumptions = compare.getByTestId('compare-inputs')
  const filter = compare.getByTestId('compare-filter')
  await expect(assumptions).toContainText('Withdrawal rule')
  await filter.click()
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(assumptions).not.toContainText('Withdrawal rule')
  await expect(assumptions).toContainText('Current age')
  await expect(assumptions).toContainText('Plan horizon')
  await filter.click()
  await expect(assumptions).toContainText('Withdrawal rule')
  await expectNoHorizontalOverflow(page)
})

test('all three selected plans can be read at a chosen age on a phone', async ({ page }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const compare = await enterCompare(page)
  await compare.getByRole('button', { name: /Add plan/ }).click()
  const chart = compare.getByTestId('compare-fan-chart')
  await expect(chart.locator('table thead th')).toHaveCount(4, { timeout: 30000 })
  const results = compare.getByTestId('compare-plan-result')
  await expect(results).toHaveCount(3)
  // The leftmost chip, line and result column refer to the same plan.
  const chips = compare.locator('.compare-plans button[aria-pressed=true]')
  await expect(chips).toHaveCount(3)
  for (const [i, chip] of (await chips.all()).entries()) {
    await expect(results.nth(i).locator('span').first()).toHaveText((await chip.innerText()).trim())
  }
  await page.setViewportSize({ width: 320, height: 740 })
  const outcomes = compare.getByRole('table', { name: 'Outcomes by plan' })
  const firstMetric = outcomes.locator('tbody tr').first()
  await expect(firstMetric).toBeInViewport({ ratio: 1 })
  const modeBar = await page.getByTestId('mode-bar').boundingBox()
  const end = (await outcomes.locator('tbody tr').last().boundingBox())!
  expect(end.y + end.height).toBeLessThanOrEqual(modeBar!.y)
  const inputs = compare.locator('.compare-table')
  expect(await inputs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  const precision = compare.getByTestId('simulation-precision')
  await expect(precision.first()).toBeHidden()
  await compare.locator('summary').click()
  await expect(precision.first()).toBeVisible()
  await compare.locator('summary').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await compare.getByTestId('compare-filter').click()
  await expect(compare.getByTestId('compare-inputs')).toContainText('The inputs shown here match.')
  const plot = chart.getByRole('slider', { name: 'Compare assets by age' })
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  const figures = chart.getByTestId('compare-year-amount')
  await expect(figures).toHaveCount(3)
  for (const [i, figure] of (await figures.all()).entries()) {
    const cell = chart.locator('table tbody tr:last-child td').nth(i)
    await expect(figure).toHaveText((await cell.textContent())!)
  }
  await chart.getByTestId('fan-table-toggle').click()
  const current = chart.locator('tr[aria-current="true"] button')
  await expect(current).toHaveText('90')
  await current.press('ArrowUp')
  await expect(current).toHaveText('89')
  await chart.getByTestId('fan-table-toggle').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '89')
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('compare-exit').click()
  await expect(page.getByTestId('fan-chart').getByRole('slider')).toHaveAttribute(
    'aria-valuenow',
    '60'
  )
})

test('a full plan library can be compared on a phone without filling the header', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    const base = data.state.plans[0]
    for (let i = 2; i <= 12; i++) {
      data.state.plans.push({
        ...base,
        id: 'later-' + i,
        name: 'Retire later with extra savings ' + i,
        nameKey: undefined,
      })
    }
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/)
  const view = await enterCompare(page)
  const results = view.getByTestId('compare-plan-result')
  await expect(results).toHaveCount(2, { timeout: 30000 })
  await expect(results.first()).toBeInViewport({ ratio: 1 })
  const choose = view.getByRole('button', { name: /Choose plans/ })
  await expect(choose).toBeVisible()
  await choose.click()
  const picker = page.getByRole('dialog', { name: 'Choose plans' })
  const third = picker.getByRole('button', { name: /savings 12$/ })
  await third.click()
  await expect(third).toHaveAttribute('aria-pressed', 'true')
  await expect(picker.getByRole('button', { name: /savings 8$/ })).toBeDisabled()
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await expect(choose).toBeFocused()
  await expect(results).toHaveCount(2)
  await choose.click()
  await expect(third).toHaveAttribute('aria-pressed', 'false')
  await third.click()
  await picker.getByRole('button', { name: 'Compare 3 plans' }).click()
  await expect(results).toHaveCount(3, { timeout: 30000 })
  await expect(results.last()).toContainText('savings 12')
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('compare-exit').click()
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Base plan')
})
