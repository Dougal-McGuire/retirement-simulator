import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  test,
} from './helpers/workspace'

async function comparison(page: Page, changes: Record<string, string>) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  if (changes.annualSavings) await openPanel(page, 'savings')
  for (const [key, value] of Object.entries(changes)) {
    const field = page.locator('#editor-' + key)
    await field.fill(value)
    await field.blur()
  }
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  const before = await readPersistedState(page)
  const chart = view.getByTestId('compare-fan-chart')
  const mode = chart.getByRole('radiogroup', { name: 'Asset view' })
  const delta = mode.getByRole('radio', { name: 'Difference' })
  const median = mode.getByRole('radio', { name: /Median/ })
  await expect(mode).toBeVisible()
  const plot = chart.getByRole('slider')
  const heads = chart.locator('.compare-reader dl dd:last-child')
  const rows = chart.getByTestId('compare-year-table').locator('tbody tr')
  const toggle = chart.getByTestId('fan-table-toggle')
  return { view, chart, median, delta, plot, rows, heads, toggle, before }
}

test('small asset differences use the same whole euros in the chart, table and reader', async ({
  page,
}) => {
  test.slow()
  const { chart, median, delta, plot, rows, heads, toggle, before } = await comparison(page, {
    annualSavings: '49200',
  })
  await chart.locator('.ws-year-picker select').selectOption('67')
  await expect(chart.getByTestId('compare-year-amount')).toHaveText(['€1,129,142', '€1,115,025'])
  await expect(heads.last()).toHaveText('−€14,117')
  await median.press('ArrowRight')
  await expect(delta).toBeFocused()
  await expect(delta).toHaveAttribute('aria-checked', 'true')
  await expect(plot).toHaveAccessibleName('Difference in median assets by age')
  await expect(plot).toHaveAccessibleDescription(/Zero = Base plan 2/)
  await expect(plot).toHaveAttribute('aria-valuetext', /Age 67.*Reference.*−€14,117/)
  await expect(plot.locator('svg g path')).toHaveCount(2)
  const ticks = chart.locator('.ws-asset-ticks')
  await expect(ticks).toContainText('€0')
  await expect(ticks).toContainText('−€')
  const point = await plot
    .locator('.ws-year-cursor span')
    .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().y))
  expect(point[1] - point[0]).toBeGreaterThan(80)
  await toggle.click()
  const today = chart.locator('tr[aria-current="true"]')
  await expect(today.locator('td')).toHaveText(['Reference', '−€14,117'])
  await rows.first().getByRole('button').click()
  await expect(heads.last()).toHaveText('−€1,200')
  await delta.press('ArrowLeft')
  await expect(median).toBeFocused()
  await expect(today.locator('td').first()).not.toHaveText('Reference')
  await toggle.click()
  await expect(plot).toHaveAttribute('aria-valuenow', '55')
  await expect(plot).toHaveAccessibleName('Compare assets by age')
  expect(await readPersistedState(page)).toEqual(before)
})

test('there is no difference outside the shared ages, including in the keyboard reading', async ({
  page,
}) => {
  test.slow()
  const { chart, delta, plot, rows, heads, toggle, before } = await comparison(page, {
    currentAge: '58',
    endAge: '82',
  })
  await delta.click()
  await plot.press('Home')
  await expect(plot).toHaveAttribute('aria-valuetext', /Age 55.*No comparison at this age/)
  await expect(heads.last()).toHaveText('—')
  await expect(plot.locator('.ws-year-cursor span')).toHaveCount(0)
  await expect(rows.first().locator('td')).toHaveText(['—', '—'])
  await expect(rows.last().locator('td')).toHaveText(['—', '—'])
  await chart.locator('.ws-year-picker select').selectOption('60')
  await expect(heads.last()).toHaveText('+€335,456')
  await page.setViewportSize({ width: 320, height: 740 })
  await toggle.click()
  await expect(chart.locator('tr[aria-current=true] td time')).toHaveCount(2)
  await expect(chart.locator('tr[aria-current=true] td').last()).toContainText('+€335,456')
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
})

test('identical balances have a single zero line and period choices still work', async ({
  page,
}) => {
  const { chart, view, plot, delta } = await comparison(page, {})
  await page.setViewportSize({ width: 390, height: 844 })
  await view.getByRole('button', { name: /Add plan/ }).click()
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(3, { timeout: 45000 })
  await delta.click()
  await expect(plot).toHaveAccessibleDescription(/match to the nearest euro/)
  await expect(chart.locator('.ws-asset-ticks span')).toHaveText(['€0'])
  await expect(plot).toHaveAttribute('aria-valuetext', /±€0.*±€0/)
  await chart.getByTestId('fan-options-trigger').click()
  const options = chart.getByTestId('fan-options')
  await expect(options.locator('.ws-fan-scale')).toHaveCount(0)
  await options.getByRole('button', { name: 'Retired', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(plot).toHaveAttribute('aria-valuemin', '60')
  await chart.getByTestId('fan-range-reset').click()
  await expect(plot).toHaveAttribute('aria-valuemin', '55')
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  const overhang = await chart.locator('.ws-asset-frame').evaluate((frame) => {
    const edge = frame.getBoundingClientRect().right
    return Array.from(
      frame.querySelectorAll('.ws-year-cursor span'),
      (marker) => marker.getBoundingClientRect().right - edge
    )
  })
  expect(overhang).toHaveLength(3)
  expect(Math.max(...overhang)).toBeLessThanOrEqual(0)
  await expectNoHorizontalOverflow(page)
})
