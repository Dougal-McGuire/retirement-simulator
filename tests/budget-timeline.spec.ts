import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  openPanel,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'

async function openExample(page: Page, width = 1194, locale = 'en') {
  await page.setViewportSize({ width, height: 834 })
  await page.goto('/' + locale)
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  await openPanel(page, 'flows')
  return openTimeline(page)
}

async function openTimeline(page: Page) {
  const timeline = page.getByTestId('cashflow-timeline')
  const details = page.locator('details', { has: timeline })
  await details.locator('summary').click()
  await expect(timeline).toBeVisible()
  await expect(timeline.getByRole('slider')).toBeVisible()
  return timeline
}

test('the example’s annual totals change at the roof repair, pension and windfall', async ({
  page,
}) => {
  const timeline = await openExample(page)
  const before = await readPersistedState(page)
  const year = timeline.getByRole('combobox')
  const bars = timeline.getByRole('slider')
  const income = timeline.getByTestId('budget-income')
  const spending = timeline.getByTestId('budget-spending')
  const events = timeline.getByTestId('budget-events')
  const next = timeline.getByTestId('budget-next-change')
  await expect(bars).toHaveAttribute('aria-valuenow', '62')
  await expect(income).toHaveText('€21,600')
  await expect(spending).toHaveText('€62,900')
  await next.click()
  await expect(year).toHaveValue('64')
  await expect(spending).toHaveText('€90,900')
  await expect(events).toContainText('Roof renovation')
  await expect(events).toContainText('€28,000')
  await expect(timeline.locator('[data-entry="demo-roof"]')).toHaveAttribute(
    'data-status',
    'active'
  )
  await next.click()
  await expect(year).toHaveValue('65')
  await expect(spending).toHaveText('€62,900')
  await next.click()
  await expect(year).toHaveValue('67')
  await expect(income).toHaveText('€60,000')
  await expect(events).toContainText('Statutory pension')
  await expect(events).toContainText('Part-time consulting')
  await expect(timeline.locator('[data-entry="demo-parttime"]')).toHaveAttribute(
    'data-status',
    'ended'
  )
  await next.click()
  await expect(year).toHaveValue('70')
  await expect(income).toHaveText('€140,000')
  await expect(events).toContainText('Inheritance')
  await bars.press('End')
  await expect(year).toHaveValue('92')
  await expect(next).toBeDisabled()
  await timeline.getByTestId('budget-previous-change').click()
  await expect(year).toHaveValue('91')
  await bars.press('ArrowLeft')
  await expect(spending).toHaveText('€89,300')
  await bars.press('Home')
  await expect(income).toHaveText('€0')
  await expect(spending).toHaveText('€0')
  await expect(timeline).toContainText('salary')
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('touching a budget year opens that same year in cash flow without editing a plan', async ({
  browser,
}) => {
  const page = await browser.newPage({ hasTouch: true })
  try {
    const timeline = await openExample(page, 320, 'de')
    const plot = timeline.getByRole('slider')
    await expect(plot).toBeInViewport({ ratio: 1 })
    const rect = (await plot.boundingBox())!
    expect(rect.width).toBeGreaterThanOrEqual((await timeline.boundingBox())!.width - 2)
    expect(rect.height).toBeGreaterThanOrEqual(80)
    await plot.tap({ position: { x: (rect.width * (70 - 52 + 0.5)) / 41, y: rect.height * 0.5 } })
    await expect(plot).toHaveAttribute('aria-valuenow', '70')
    await expect(timeline.getByTestId('budget-income')).toContainText('140.000')
    expect((await plot.boundingBox())!.y).toBeCloseTo(rect.y, 0)
    await expectNoHorizontalOverflow(page)
    await timeline.getByTestId('budget-cashflow').tap()
    await expect(page.getByTestId('cashflow-year-select')).toHaveValue('70')
    await expect(page.getByTestId('cashflow-bars')).toBeInViewport()
    await expect(page.getByTestId('command-save')).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
  } finally {
    await page.close()
  }
})

test('an edit from the timeline respects the list filter and returns to the same year and item', async ({
  page,
}) => {
  const timeline = await openExample(page)
  await page.getByTestId('cashflow-filter-expense').click()
  await timeline.getByRole('combobox').selectOption('70')
  const row = timeline.locator('[data-entry="demo-inheritance"]')
  await row.click()
  const name = page.locator('#cashflow-name-demo-inheritance')
  await expect(name).toBeFocused()
  await name.press('Escape')
  await expect(row).toBeFocused()
  await row.click()
  await page.locator('#cashflow-amount-demo-inheritance').fill('17000')
  await page.getByTestId('cashflow-save-demo-inheritance').click()
  await expect(row).toBeFocused()
  await expect(row).toBeInViewport({ ratio: 1 })
  await expect(timeline.getByRole('combobox')).toHaveValue('70')
  await expect(timeline.getByTestId('budget-income')).toHaveText('€77,000')
  await expect(page.getByTestId('cashflow-filter-expense')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('cashflow-filter-all').click()
  await page.getByTestId('cashflow-switch-demo-inheritance').click()
  await expect(row).toHaveAttribute('data-status', 'off')
  await expect(timeline.getByTestId('budget-income')).toHaveText('€60,000')
  await expect(timeline.getByTestId('budget-events')).not.toContainText('Inheritance')
  await expectNoHorizontalOverflow(page)
})

test('setup shows the final one-off in the last year and no phantom payment beyond it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en/setup')
  await expect(page.getByTestId('wizard-live-result')).toHaveAttribute('data-success-rate', /\d/, {
    timeout: 30000,
  })
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Income & spending/ })
    .click()
  const timeline = await openTimeline(page)
  await expect(timeline.getByTestId('budget-cashflow')).toHaveCount(0)
  await timeline.getByRole('slider').press('End')
  await page.getByTestId('cashflow-add-open').click()
  await page.locator('#cashflow-name-new').fill('Final expense')
  await page.locator('#cashflow-amount-new').fill('1234')
  await page.locator('#cashflow-frequency-new').click()
  await page.getByRole('option', { name: /Once|One-off/i }).click()
  await page.locator('#cashflow-start-new').fill('90')
  await page.getByTestId('cashflow-add').click()
  const row = timeline.locator('[data-entry]').filter({ hasText: 'Final expense' })
  await expect(row).toHaveAttribute('data-status', 'active')
  await expect(timeline.getByTestId('budget-spending')).toHaveText('€64,134')
  const mark = row.locator('[data-span]')
  expect((await mark.boundingBox())!.width).toBeGreaterThan(1)
  await row.click()
  await page.locator('.budget-form input[id^="cashflow-start-"]').fill('91')
  await page.locator('.budget-form button[type=submit]').click()
  await expect(row).toHaveAttribute('data-status', 'outside')
  await expect(row.locator('[data-span]')).toHaveCount(0)
  await expect(timeline.getByTestId('budget-spending')).toHaveText('€62,900')
  await expectNoHorizontalOverflow(page)
})

test('a switch from an unfinished item to its ledger asks to keep the draft', async ({ page }) => {
  const timeline = await openExample(page, 390)
  await timeline.getByRole('combobox').selectOption('64')
  await timeline.locator('[data-entry="demo-roof"]').click()
  const amount = page.locator('#cashflow-amount-demo-roof')
  await amount.fill('29000')
  const go = timeline.getByTestId('budget-cashflow')
  await go.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  expect((await amount.inputValue()).replace(/\D/g, '')).toBe('29000')
  await go.click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('64')
  const state = await readPersistedState(page)
  expect(state?.working?.cashFlows).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: 'demo-roof', amount: 29000 })])
  )
})
