import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  openSection,
  readPersistedState,
} from './helpers/workspace'
import { setup } from './helpers/setup'

async function calendar(page: Page, container: Locator, age: number, currentAge = 55) {
  const picker = container.locator('.ws-year-picker')
  const select = picker.getByRole('combobox')
  const year = String((await page.evaluate(() => new Date().getFullYear())) + age - currentAge)
  await expect(picker.locator('.ws-calendar-year')).toHaveText(year)
  await expect(select.locator('option:checked')).toContainText(year)
  const fits = await picker.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const date = el.querySelector('small')!.getBoundingClientRect()
    const arrow = el.querySelector('svg')!.getBoundingClientRect()
    const control = el.querySelector('select')!.getBoundingClientRect()
    return (
      el.scrollWidth <= el.clientWidth + 1 &&
      Math.abs(control.x - r.x) < 1.1 &&
      Math.abs(control.right - r.right) < 1.1 &&
      Math.abs(control.y - r.y) < 1.1 &&
      Math.abs(control.bottom - r.bottom) < 1.1 &&
      r.width >= 44 &&
      r.height >= 44 &&
      date.top >= arrow.bottom - 1 &&
      date.bottom <= r.bottom + 1 &&
      date.left >= r.left - 1 &&
      date.right <= r.right + 1
    )
  })
  expect(fits).toBe(true)
  await expectNoHorizontalOverflow(page)
}
test('a calendar year follows the asset range, the ledger and withdrawals without editing the plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const state = await readPersistedState(page)
  const chart = page.getByTestId('fan-chart')
  await calendar(page, chart, 60)
  await chart.getByTestId('fan-options-trigger').click()
  const options = chart.getByTestId('fan-options')
  await options.getByRole('button', { name: 'Ruhestand' }).click()
  const start = options.getByRole('slider').first()
  await start.press('ArrowRight')
  await expect(start).toHaveValue('61')
  await start.press('Escape')
  await calendar(page, chart, 61)
  await chart.getByRole('combobox').selectOption('67')
  await calendar(page, chart, 67)
  await chart.getByTestId('year-cashflow').click()
  const ledger = page.getByTestId('cashflow-ledger')
  await calendar(page, ledger, 67)
  await ledger.getByTestId('next-year').click()
  await calendar(page, ledger, 68)
  await openSection(page, 'withdrawal')
  await calendar(page, page.getByTestId('spending-corridor-chart'), 68)
  await openSection(page, 'cashflow')
  await page.getByTestId('cashflow-sum').click()
  await expect(ledger.locator('.ws-calendar-year')).toHaveCount(0)
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('retirement')
  expect(await readPersistedState(page)).toEqual(state)
})
test('correcting the starting age moves the same selected age to a different calendar year in the result and budget', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation')
  const chart = page.getByTestId('fan-chart')
  await chart.getByRole('combobox').selectOption('64')
  await calendar(page, chart, 64)
  await openPanel(page, 'person')
  const age = page.locator('#editor-currentAge')
  await age.fill('56')
  await age.press('Enter')
  await calendar(page, chart, 64, 56)
  await openPanel(page, 'flows')
  const timeline = page.getByTestId('cashflow-timeline')
  await page.locator('details', { has: timeline }).locator('summary').click()
  await timeline.getByRole('combobox').selectOption('64')
  await calendar(page, timeline, 64, 56)
  await chart.getByTestId('year-cashflow').click()
  await calendar(page, page.getByTestId('cashflow-ledger'), 64, 56)
})
test('the setup chart associates its selected age with the same calendar year as the workspace', async ({
  page,
}) => {
  const { overview } = await setup(page, 'en', 1194, 834)
  const preview = page.getByTestId('wizard-assets-chart')
  await preview.getByRole('combobox').selectOption('68')
  await calendar(page, preview, 68)
  await overview.click()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/)
  const chart = page.getByTestId('fan-chart')
  await chart.getByRole('combobox').selectOption('68')
  await calendar(page, chart, 68)
})
