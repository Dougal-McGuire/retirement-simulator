import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  duplicateActivePlan,
  openPanel,
  enterCompare,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function compared(page: Page) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await openPanel(page, 'savings')
  const field = page.locator('#editor-annualSavings')
  await field.fill('49200')
  await field.blur()
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  const chart = page.getByTestId('compare-fan-chart')
  const age = chart.locator('.ws-year-picker select')
  await age.selectOption('67')
  const expand = chart.getByTestId('fan-expand')
  await expect(expand).toBeVisible()
  const toggle = chart.getByTestId('fan-table-toggle')
  const plot = chart.getByRole('slider')
  const dialog = page.getByTestId('expanded-chart')
  const delta = chart.getByRole('radio', { name: 'Difference' })
  const row = chart.locator('tr[aria-current="true"]')
  const options = chart.getByTestId('fan-options-trigger')
  const before = await readPersistedState(page)
  return { view, chart, age, expand, toggle, plot, dialog, delta, row, options, before }
}

test('expand a comparison and return to the same difference, zoom and table', async ({ page }) => {
  test.slow()
  const { view, chart, age, expand, toggle, plot, dialog, delta, row, options, before } =
    await compared(page)
  await delta.tap()
  await expand.press('Enter')
  await expect(dialog).toBeVisible()
  await expect(expand).toBeFocused()
  await expect(plot).toHaveAttribute('aria-valuetext', /Age 67.*−€14,117/)
  await expect(chart).toHaveCount(1)
  await options.click()
  const settings = chart.getByTestId('fan-options')
  await settings.getByRole('button', { name: 'Retired', exact: true }).tap()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await expect(options).toBeFocused()
  await expect(plot).toHaveAttribute('aria-valuemin', '60')
  await toggle.tap()
  await expect(row.locator('td')).toHaveText(['Reference', '−€14,117'])
  await row.getByRole('button').press('ArrowDown')
  await expect(age).toHaveValue('68')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(expand).toBeFocused()
  await expect(expand).toBeInViewport({ ratio: 1 })
  await expect(chart.getByTestId('fan-range-reset')).toHaveText(/60–90/)
  await expect(age).toHaveValue('68')
  await expect(delta).toHaveAttribute('aria-checked', 'true')
  await expect(row.getByRole('button')).toContainText('68')
  await expect(view).toBeVisible()
  await expect(page).toHaveURL(/#compare$/)
  expect(await readPersistedState(page)).toEqual(before)
})

test('in landscape the chart, last year and both plan values fit together without the workspace bars', async ({
  page,
}) => {
  test.slow()
  const { chart, age, expand, toggle, plot, dialog, delta, row, before } = await compared(page)
  await page.setViewportSize({ width: 568, height: 320 })
  await expand.tap()
  await expect(dialog).toBeVisible()
  await delta.tap()
  // The short chart drops alternate tick labels. The active plan
  // must still have a named baseline whichever side the gap is on.
  await expect(chart.locator('.ws-asset-ticks span').filter({ hasText: /^€0$/ })).toBeVisible()
  await plot.press('End')
  await expect(age).toHaveValue('90')
  const last = chart.getByTestId('compare-year-amount').last()
  await expect(last).toHaveText('€1,178,178')
  for (const field of [expand, plot, last, age]) await expect(field).toBeInViewport({ ratio: 0.99 })
  await expectNoHorizontalOverflow(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(plot).toBeInViewport({ ratio: 0.99 })
  await expect(last).toBeInViewport({ ratio: 0.99 })
  await toggle.tap()
  await expect(row).toBeInViewport({ ratio: 0.99 })
  await expect(expand).toBeInViewport({ ratio: 0.99 })
  await expand.tap()
  await expect(dialog).toHaveCount(0)
  await expect(age).toHaveValue('90')
  await expect(expand).toBeFocused()
  await expect
    .poll(() =>
      expand.evaluate((button) => {
        const r = button.getBoundingClientRect()
        return button.contains(
          document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        )
      })
    )
    .toBe(true)
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})
