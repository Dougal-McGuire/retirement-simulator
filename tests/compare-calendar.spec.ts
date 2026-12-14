import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  test,
} from './helpers/workspace'

async function compare(page: Page, different: boolean) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  if (different) {
    for (const [key, value] of [
      ['currentAge', '58'],
      ['endAge', '82'],
    ]) {
      const field = page.locator('#editor-' + key)
      await field.fill(value)
      await field.blur()
    }
  }
  const before = await readPersistedState(page)
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  const chart = view.getByTestId('compare-fan-chart')
  const paid = view.getByTestId('compare-spending')
  const plot = chart.getByRole('slider', { name: 'Compare assets by age' })
  const now = await page.evaluate(() => new Date().getFullYear())
  return { chart, paid, plot, now, before }
}

test('the same age can fall in different calendar years in each plan', async ({ page }) => {
  test.slow()
  const { chart, paid, plot, now, before } = await compare(page, true)
  const reader = chart.locator('.compare-reader')
  const dates = reader.locator('time')
  const paidDates = paid.locator('tbody th time')
  const first = String(now + 2),
    second = String(now + 5)
  await expect(reader).toContainText('different calendar years')
  await expect(dates).toHaveText([first, second])
  await expect(paidDates).toHaveText([first, second])
  await expect(plot).toHaveAttribute('aria-valuetext', new RegExp(first + '.*' + second))
  await expect(chart.getByTestId('compare-year-amount')).toHaveText(['€802,205', '€1,137,661'])
  await expect(reader.locator('.ws-calendar-year')).toHaveCount(0)
  await plot.press('Home')
  await expect(dates).toHaveText([String(now)])
  await expect(paidDates).toHaveText([String(now)])
  await expect(chart.getByTestId('compare-year-amount').first()).toHaveText('—')
  await page.setViewportSize({ width: 320, height: 740 })
  await paid.getByTestId('compare-shared-end').click()
  const joint = [String(now + 24), String(now + 27)]
  await expect(dates).toHaveText(joint)
  await expect(paidDates).toHaveText(joint)
  await chart.getByTestId('fan-table-toggle').click()
  const row = chart.getByTestId('compare-year-table').locator('tr[aria-current="true"]')
  await expect(row.locator('td time')).toHaveText(joint)
  await row.getByRole('button').press('ArrowDown')
  await expect(row.locator('td time')).toHaveText([String(now + 28)])
  await expect(dates).toHaveText([String(now + 28)])
  await expect(paidDates).toHaveText([String(now + 28)])
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
})

test('plans with a common starting age share one date beside each age heading', async ({
  page,
}) => {
  const { chart, paid, plot, now } = await compare(page, false)
  const reader = chart.locator('.compare-reader')
  await expect(reader.locator('.ws-calendar-year')).toHaveText(String(now + 5))
  await expect(reader.getByRole('combobox').locator('option:checked')).toContainText(
    String(now + 5)
  )
  await expect(reader.locator('dt time')).toHaveCount(0)
  await expect(paid.locator('tbody th time')).toHaveCount(0)
  await plot.press('End')
  await expect(reader.locator('.ws-calendar-year')).toHaveText(String(now + 35))
  await expect(paid.locator('h3 time')).toHaveText(String(now + 35))
  await expectNoHorizontalOverflow(page)
})
