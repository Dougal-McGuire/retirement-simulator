import type { Locator, Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  isPainted,
  openPanel,
  test,
  waitForScrollSettled,
} from './helpers/workspace'

async function changedCopy(page: Page, save = false) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const panel = await openPanel(page, 'flows')
  const row = panel.getByTestId('cashflow-row-food')
  await row.locator('[data-row-action="edit"]').click()
  await panel.getByRole('button', { name: 'Advanced options' }).click()
  await panel.locator('#cashflow-growth-food').fill('1.125')
  await panel.getByTestId('cashflow-save-food').click()
  await openPanel(page, 'market')
  const roi = page.locator('#editor-averageROI-input')
  await roi.fill('7.04')
  await roi.press('Enter')
  if (save) {
    await page.getByTestId('command-save').click()
    await expect(page.getByTestId('command-save')).toHaveCount(0)
  }
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  return view
}

async function duplicateReference(view: Locator) {
  await view.getByRole('button', { name: /Add plan/ }).click()
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(3, { timeout: 45000 })
}

async function scrollToLast(page: Page) {
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  )
  await waitForScrollSettled(page)
}

async function checkHeader(page: Page, count: number) {
  const inputs = page.getByTestId('compare-inputs')
  const buttons = inputs.locator('thead button')
  await expect(buttons).toHaveCount(count)
  await expect.poll(() => isPainted(buttons.first())).toBe(true)
  for (const button of await buttons.all()) {
    await expect(button).toBeInViewport({ ratio: 1 })
    expect(await isPainted(button)).toBe(true)
    const box = (await button.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
  }
  const aligned = await inputs.evaluate((table) => {
    const row = table.querySelector('tbody tr:last-child')!
    const values = Array.from(row.querySelectorAll('td.ds-num'))
    const labels = Array.from(table.querySelectorAll('thead th.ds-num'))
    return labels.map((label, i) => {
      const head = label.getBoundingClientRect()
      const cell = values[i].getBoundingClientRect()
      return Math.abs(head.left - cell.left) < 2 && Math.abs(head.right - cell.right) < 2
    })
  })
  expect(aligned).toEqual(Array(count).fill(true))
  await expectNoHorizontalOverflow(page)
}

test('the tablet comparison uses the full width below the chart and flags just the differing cells', async ({
  page,
}) => {
  test.slow()
  // The added copy and its saved source match. Only the original differs.
  const view = await changedCopy(page, true)
  await page.getByTestId('compare-filter').click()
  await duplicateReference(view)
  const table = view.getByTestId('compare-inputs')
  await expect(table).toContainText('7.04%')
  const top = await table.evaluate((table) => {
    const chart = document.querySelector('[data-testid="compare-fan-chart"]')!
    return table.getBoundingClientRect().top - chart.getBoundingClientRect().bottom
  })
  expect(top).toBeGreaterThan(0)
  expect((await table.boundingBox())!.width).toBeGreaterThan(1000)
  for (const name of [/^Expected return/, /^Groceries/]) {
    const row = table.getByRole('row', { name })
    await expect(row.getByRole('rowheader')).toBeVisible()
    await expect(row.locator('[data-different]')).toHaveCount(1)
    await expect(row.locator('td.ds-num').last()).toHaveAttribute('data-different', 'true')
  }
  // A different growth rate changes the future, not today's grocery bill.
  const changed = table.getByRole('row', { name: /^Groceries/ }).locator('[data-different]')
  await expect(changed.locator('.compare-flow-amount')).toHaveCSS('font-weight', '400')
  await expect(changed.getByTestId('compare-flow-indexing')).toHaveCSS('font-weight', '600')
  await expect(view.getByTestId('compare-difference-count')).toHaveText('2 differences')
  await expectNoHorizontalOverflow(page)
})

test('in a two-plan comparison a phone gives each label its own line and keeps editing in reach', async ({
  page,
}) => {
  test.slow()
  const view = await changedCopy(page)
  await page.setViewportSize({ width: 320, height: 620 })
  const table = view.getByTestId('compare-inputs')
  await scrollToLast(page)
  await checkHeader(page, 2)
  const fullLine = await table.evaluate((element) => {
    const row = element.querySelector('tbody tr')!
    const label = row.firstElementChild!.getBoundingClientRect()
    const firstValue = row.children[1].getBoundingClientRect()
    return label.width >= element.clientWidth - 2 && label.bottom <= firstValue.top + 1
  })
  expect(fullLine).toBe(true)
  await table.locator('thead button').first().click()
  await expect(page.getByTestId('compare-view')).toHaveCount(0)
  await expect(page.getByTestId('mode-edit')).toHaveAttribute('aria-pressed', 'true')
})

test('three headings stay aligned through scrolling, rotation and a keyboard trip to the filter', async ({
  page,
}) => {
  test.slow()
  const view = await changedCopy(page)
  await duplicateReference(view)
  for (const [width, height] of [
    [390, 740],
    [568, 320],
    [320, 568],
    [768, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await scrollToLast(page)
    await checkHeader(page, 3)
    const head = page.locator('.compare-header')
    const bounds = (await head.boundingBox())!
    const tableHead = (await view.getByTestId('compare-inputs').locator('thead').boundingBox())!
    expect(tableHead.y).toBeGreaterThanOrEqual(bounds.y + bounds.height - 1)
    expect(await isPainted(page.getByTestId('compare-exit'))).toBe(true)
  }
  await view.getByTestId('compare-inputs').locator('thead button').first().focus()
  await page.keyboard.press('Shift+Tab')
  const filter = view.getByTestId('compare-filter')
  await expect(filter).toBeFocused()
  await expect.poll(() => isPainted(filter)).toBe(true)
  await page.keyboard.press('Space')
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => isPainted(filter)).toBe(true)
})

test('a landscape phone leaves the last row readable between the pinned columns and draft actions', async ({
  page,
}) => {
  test.slow()
  const view = await changedCopy(page)
  await page.setViewportSize({ width: 568, height: 320 })
  const inputs = view.getByTestId('compare-inputs')
  await inputs
    .locator('tbody tr:last-child')
    .evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'center' }))
  await waitForScrollSettled(page)
  await checkHeader(page, 2)
  const header = (await inputs.locator('thead').boundingBox())!
  const bottom = (await page.getByTestId('bar-dirty').boundingBox())!
  expect(bottom.y - header.y - header.height).toBeGreaterThanOrEqual(80)
  await expect(page.getByTestId('compare-exit')).toBeInViewport({ ratio: 1 })
  const exit = page.getByTestId('compare-exit')
  await exit.focus()
  await page.keyboard.press('Shift+Tab')
  await expect.poll(() => isPainted(view.getByRole('button', { name: /Add plan/ }))).toBe(true)
  await expect(page.getByTestId('result-dock')).toBeInViewport({ ratio: 1 })
})
