import type { Locator, Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  test,
} from './helpers/workspace'

async function expectRateInView(rate: Locator) {
  await expect
    .poll(() =>
      rate.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [r.top + 2, r.bottom - 2].every((y) =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y))
        )
      })
    )
    .toBe(true)
}

async function openAges(page: Page, locale = 'de') {
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  await page.getByTestId('withdrawal-tab-age').click()
  const planner = page.getByTestId('retirement-age-planner')
  const table = planner.getByRole('table')
  await expect(table).toBeVisible({ timeout: 60000 })
  const summary = planner.getByTestId('age-comparison')
  const chart = planner.getByTestId('age-comparison-chart')
  const pick = planner.getByTestId('age-selection')
  const selected = planner.getByTestId('age-inspected')
  const current = planner.getByTestId('age-planned')
  const earliest = table.locator('tbody [data-earliest]')
  const entry = (age: number) =>
    table
      .locator('tbody tr')
      .filter({ has: page.getByRole('rowheader', { name: String(age), exact: true }) })
  return { planner, table, summary, chart, pick, selected, current, earliest, entry }
}

test('the first qualifying age and planned age are visible together and use the exact table values', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { planner, chart, pick, selected, current, earliest, entry } = await openAges(page)
  const before = await readPersistedState(page)
  await expect(chart).toBeInViewport({ ratio: 0.999 })
  const rate = planner.getByTestId('age-result-rate')
  await expect(current).toBeInViewport({ ratio: 0.999 })
  await expect(selected).toBeInViewport({ ratio: 0.999 })
  await expect(current).toContainText('60')
  await expect(current.getByTestId('age-success')).toHaveText(
    await entry(60).locator('td').first().innerText()
  )
  await expect(current.getByTestId('age-supported')).toHaveText(
    await entry(60)
      .locator('td')
      .nth(1)
      .evaluate((cell) => cell.firstChild?.textContent?.trim() ?? '')
  )
  const goal = await earliest.locator('th span').innerText()
  const date = await page.evaluate(() => new Date().getFullYear() + 10)
  await expect(earliest.locator('th time')).toHaveText(String(date))
  await expect(earliest.locator('th')).toHaveAccessibleName('65')
  expect(goal).toBe('65')
  await expect(pick).toHaveValue(goal)
  await expect(rate).toHaveText(await earliest.locator('td').first().innerText())
  await expect(chart).toHaveAttribute('role', 'slider')
  for (const [key, age] of [
    ['ArrowLeft', 64],
    ['PageUp', 69],
    ['End', 90],
    ['Home', 55],
  ] as const) {
    await chart.press(key)
    const row = entry(age)
    const result = await row.locator('td').first().innerText()
    const amount = await row
      .locator('td')
      .nth(1)
      .evaluate((cell) => cell.firstChild?.textContent?.trim() ?? '')
    await expect(pick).toHaveValue(String(age))
    await expect(chart).toHaveAttribute('aria-valuenow', String(age))
    await expect(chart).toHaveAttribute('aria-valuetext', new RegExp(String(age)))
    await expect(selected.getByTestId('age-success')).toHaveText(result)
    await expect(selected.getByTestId('age-supported')).toHaveText(amount)
    await expect(rate).toHaveText(await earliest.locator('td').first().innerText())
  }
  await expect(planner.getByTestId('age-use-selection')).toHaveCount(0)
  await planner.getByTestId('age-jump-earliest').click()
  await expect(pick).toHaveValue(goal)
  await planner.getByTestId('age-to-table').click()
  const selectedRate = planner.getByTestId(`age-table-inspect-${goal}`)
  await expectRateInView(selectedRate)
  await expect(selectedRate).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(planner.getByTestId(`age-planner-apply-${goal}`)).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('the phone shows the fixed-budget answer before the inputs and scrubs without applying', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { planner, chart, selected, current, entry, pick } = await openAges(page, 'en')
  await expect(planner.getByRole('status')).toBeInViewport({ ratio: 0.999 })
  await expect(current.getByTestId('age-success')).toBeInViewport({ ratio: 0.999 })
  await expect(selected.getByTestId('age-success')).toBeInViewport({ ratio: 0.999 })
  await expect(planner.getByTestId('age-goals')).toBeVisible()
  await chart.scrollIntoViewIfNeeded()
  const rect = (await chart.boundingBox())!
  await chart.click({ position: { x: (rect.width * (72 - 55 + 0.5)) / 36, y: rect.height / 2 } })
  await expect(pick).toHaveValue('72')
  await expect(selected.getByTestId('age-success')).toHaveText(
    await entry(72).locator('td').first().innerText()
  )
  expect((await readPersistedState(page))?.draft).toBeNull()
  await planner.getByTestId('age-to-table').click()
  await expect(entry(72)).toBeInViewport({ ratio: 0.99 })
  await expect(entry(72)).toHaveAttribute('data-inspected', 'true')
  await expect(planner.getByTestId('age-current')).toContainText('60')
  await expectNoHorizontalOverflow(page)
})

test('changing the inspected age is separate from changing the plan and Undo restores the original age', async ({
  page,
}) => {
  test.slow()
  const { planner, pick, current, entry } = await openAges(page)
  await expect(pick).toBeVisible()
  await pick.selectOption('64')
  await expect(current).toContainText('60')
  await planner.getByTestId('age-use-selection').click()
  await expect(current).toContainText('64')
  await expect(entry(64)).toHaveAttribute('aria-current', 'true')
  expect((await readPersistedState(page))?.working?.retirementAge).toBe(64)
  await page.getByTestId('age-applied-undo').click()
  await expect(current).toContainText('60')
  await expect(entry(60)).toHaveAttribute('aria-current', 'true')
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('changing a test removes the old forecast and handles a missing planned age and missing goal', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  const { planner, chart, summary, pick, table } = await openAges(page, 'en')
  await expect(planner.getByTestId('age-goals')).toBeVisible()
  await planner.getByTestId('age-goals').click()
  const budget = planner.getByRole('spinbutton', { name: 'Living costs (€/month)' })
  await expect(budget).toBeFocused()
  await budget.fill('500000')
  await expect(summary).toHaveCount(0)
  await expect(table).toHaveCount(0)
  await expect(budget).toBeInViewport({ ratio: 0.999 })
  await planner.getByRole('spinbutton', { name: 'Latest age to compare' }).fill('59')
  await planner.getByRole('button', { name: 'Compare ages' }).click()
  await expect(planner.getByRole('status')).toContainText('No age', { timeout: 45000 })
  await expect(chart).toHaveAttribute('aria-valuemax', '59')
  await expect(planner.getByTestId('age-zero-rates')).toHaveText('0% at every age tested')
  await chart.press('Home')
  await expect(planner.getByTestId('age-inspected').getByTestId('age-success')).toHaveText('0%')
  await chart.press('End')
  await expect(pick).toHaveValue('59')
  await expect(planner.getByTestId('age-planned')).toContainText(/outside/i)
  await expect(planner.getByTestId('age-planner-apply-earliest')).toHaveCount(0)
  await expect(planner.getByTestId('age-result-rate')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('monthly change compares the inspected and planned ages, even when they are years apart', async ({
  page,
}) => {
  test.slow()
  const { planner, pick, current, selected } = await openAges(page, 'en')
  const change = planner.getByTestId('age-budget-change')
  await expect(change).toBeVisible()
  const euros = (text: string) => Number(text.replace(/[^\d−-]/g, '').replace('−', '-'))
  for (const age of [65, 58, 60, 74]) {
    await pick.selectOption(String(age))
    const now = euros(await current.getByTestId('age-supported').innerText())
    const other = euros(await selected.getByTestId('age-supported').innerText())
    expect(euros(await change.innerText())).toBe(other - now)
    await expect(change).toHaveAttribute('data-sign', String(Math.sign(other - now)))
  }
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('resetting an income-free age test restores the plan settings and the automatic comparison', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  const { planner, table, summary, selected } = await openAges(page, 'en')
  await expect(summary).toBeVisible()
  const original = await readPersistedState(page)
  const amount = await selected.getByTestId('age-supported').innerText()
  const income = planner.getByTestId('age-planner-include-income')
  await income.click()
  await expect(table).toHaveCount(0)
  await expect(income).toHaveAttribute('aria-checked', 'false')
  await planner.getByRole('spinbutton', { name: 'Living costs (€/month)' }).fill('900')
  await planner.getByRole('button', { name: 'Compare ages' }).click()
  await expect(table).toBeVisible({ timeout: 60000 })
  await expect(planner.getByText(/Pensions and income excluded/)).toBeVisible()
  await planner.getByTestId('age-reset').click()
  await expect(income).toHaveAttribute('aria-checked', 'true')
  await expect(table).toBeVisible({ timeout: 60000 })
  await expect(selected.getByTestId('age-supported')).toHaveText(amount)
  await expect(planner.getByTestId('age-reset')).toHaveCount(0)
  expect(await readPersistedState(page)).toEqual(original)
  await expectNoHorizontalOverflow(page)
})

test('restoring the exact budget while typing keeps the field visible as the answer returns', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  const { planner, table } = await openAges(page, 'en')
  await planner.getByTestId('age-goals').click()
  const budget = planner.getByRole('spinbutton', { name: 'Living costs (€/month)' })
  await expect(budget).toBeFocused()
  const old = await budget.inputValue()
  // The initial monthly display rounds the €62,900 year. Typing those
  // cents explicitly is a different test. Establish that exact run first.
  await budget.press('End')
  await budget.press('Backspace')
  await page.keyboard.type(old.slice(-1))
  await expect(budget).toHaveValue(old)
  await expect(planner.getByTestId('age-year-budget')).toContainText('€62,900.04')
  await expect(table).toHaveCount(0)
  await planner.getByRole('button', { name: 'Compare ages', exact: true }).click()
  await expect(table).toBeVisible({ timeout: 60000 })
  await planner.getByTestId('age-goals').click()
  await expect(budget).toBeFocused()
  const visible = () =>
    budget.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el
    })
  await expect.poll(visible).toBe(true)
  await budget.press('End')
  await budget.press('Backspace')
  await expect(table).toHaveCount(0)
  await expect(budget).toBeFocused()
  await expect.poll(visible).toBe(true)
  await page.keyboard.type(old.slice(-1))
  await expect(budget).toHaveValue(old)
  await expect(table).toBeVisible()
  await expect(budget).toBeFocused()
  await expect.poll(visible).toBe(true)
})

test('testing only the current age explains a comparison-only result without offering to change the plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { planner, table, selected } = await openAges(page)
  const target = planner.getByRole('spinbutton', { name: 'Höchstes Vergleichsalter' })
  await target.fill('55')
  await expect(table).toHaveCount(0)
  await planner.getByRole('button', { name: 'Alter vergleichen' }).click()
  await expect(table).toBeVisible({ timeout: 45000 })
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await expect(planner.getByTestId('age-comparison-chart')).toHaveCount(0)
  await expect(planner.getByTestId('age-selection')).toHaveCount(0)
  await expect(planner.getByTestId('age-table-inspect-55')).toHaveCount(0)
  await expect(selected).toContainText('Mit 55')
  await expect(selected.getByTestId('age-success')).toHaveText(
    await table.locator('tbody td').first().innerText()
  )
  await expect(planner.getByTestId('age-use-selection')).toHaveCount(0)
  await expect(planner.getByTestId('age-planner-apply-earliest')).toHaveCount(0)
  await expect(planner.getByTestId('age-comparison')).toContainText('nach 55')
  await expectNoHorizontalOverflow(page)
})

test('choosing a rate in the full age table returns to the chart without changing the plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { planner, entry, chart, pick, selected } = await openAges(page, 'en')
  await planner.getByTestId('age-to-table').click()
  const original = await readPersistedState(page)
  const rate = entry(61).getByTestId('age-table-inspect-61')
  await expect(rate).toBeVisible()
  const box = await rate.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeGreaterThanOrEqual(44)
  const text = await rate.innerText()
  await rate.focus()
  await page.keyboard.press('Enter')
  await expect(chart).toHaveAttribute('aria-valuenow', '61')
  await expect(selected.getByTestId('age-success')).toHaveText(text)
  await expect(pick).toBeFocused()
  await expect(pick).toBeInViewport({ ratio: 0.99 })
  expect(await readPersistedState(page)).toEqual(original)
  await expectNoHorizontalOverflow(page)
})

test('the first and last table rows stay clear of both bars on a landscape phone', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  const { planner, pick } = await openAges(page, 'en')
  for (const age of [90, 88, 55]) {
    await pick.selectOption(String(age))
    await planner.getByTestId('age-to-table').click()
    const rate = planner.getByTestId(`age-table-inspect-${age}`)
    await expectRateInView(rate)
    await rate.click()
    await expect(pick).toBeFocused()
    await expect(pick).toHaveValue(String(age))
  }
})

test('spoken names contain the words printed on each table action', async ({ page }) => {
  test.slow()
  const { planner } = await openAges(page)
  for (const age of [60, 61]) {
    const button = planner.getByTestId(`age-planner-apply-${age}`)
    const printed = await button.innerText()
    expect(printed.length).toBeGreaterThan(0)
    await expect(button).toHaveAccessibleName(new RegExp(printed, 'i'))
  }
})

test('scrubbing through ages keeps the chart still when the deltas change length', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const { pick, chart } = await openAges(page)
  await page.evaluate(() => document.fonts.ready)
  const tops: number[] = []
  for (const age of [65, 64, 90, 60, 55, 67]) {
    await pick.selectOption(String(age))
    await expect(chart).toHaveAttribute('aria-valuenow', String(age))
    tops.push(await chart.evaluate((el) => el.getBoundingClientRect().top + window.scrollY))
  }
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1)
  await expectNoHorizontalOverflow(page)
})
