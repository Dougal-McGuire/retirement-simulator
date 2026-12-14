import type { Page } from '@playwright/test'
import { test, expect, gotoWorkspace, readPersistedState } from './helpers/workspace'
test.use({ hasTouch: true })

async function history(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const id = (name: string) => page.getByTestId(name)
  const table = id('strategy-compare-table')
  await id('withdrawal-tab-compare').tap()
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  const picker = id('strategy-compare-age')
  await picker.selectOption('78')
  const plots = table.getByTestId('strategy-series')
  const markers = (age: number) =>
    expect
      .poll(() => plots.evaluateAll((nodes) => nodes.map((el) => el.dataset.age)))
      .toEqual(Array(5).fill(String(age)))
  const last = table.locator('tbody tr').last()
  const settle = () =>
    page.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
    )
  const end = async () => {
    await last.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await settle()
  }
  const toggle = id('strategy-compare-history')
  return { table, plots, picker, markers, settle, end, toggle }
}

test('showing the last trend after a touch keeps the age that was selected', async ({ page }) => {
  test.slow()
  const { plots, picker, markers, end, toggle, settle } = await history(page, 1194, 680)
  const before = await readPersistedState(page)
  await end()
  await toggle.tap()
  await markers(78)
  await end()
  await expect(picker).toHaveValue('78')
  await markers(78)
  const plot = plots.nth(3)
  const rect = (await plot.boundingBox())!
  await page.mouse.move(rect.x + rect.width * 0.8, rect.y + rect.height * 0.5)
  await markers(84)
  await plot.tap({ position: { x: rect.width * 0.4, y: rect.height * 0.5 } })
  await expect(picker).toHaveValue('72')
  await markers(72)
  await page.evaluate(() => window.scrollBy(0, -72))
  await settle()
  await markers(72)
  await end()
  await markers(72)
  expect(await readPersistedState(page)).toEqual(before)
})

test('replaying the stationary pointer cannot replace a keyboard reading, moving the mouse still previews', async ({
  page,
}) => {
  test.slow()
  const { plots, picker, markers, toggle, settle } = await history(page, 1366, 930)
  await toggle.tap()
  const keyboard = plots.first()
  const plot = plots.nth(2)
  const box = (await plot.boundingBox())!
  const y = Math.round(box.y + box.height / 2)
  const x = Math.round(box.x + box.width * 0.3)
  await page.mouse.move(x, y)
  await markers(69)
  await keyboard.press('End')
  await expect(picker).toHaveValue('90')
  await markers(90)
  // WebKit can repeat a mouse move at the screen position of a previous
  // tap or mouse move when the page shifts beneath that point.
  await plot.dispatchEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y })
  await settle()
  await markers(90)
  await page.mouse.move(box.x + box.width * 0.7, y)
  await markers(81)
  await expect(picker).toHaveValue('90')
  await page.mouse.move(0, 0)
  await markers(90)
})

test('a moving pointer previews the draft difference even when the browser reports zero movement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await page.getByTestId('editor-retirementAge-increase').click()
  const chart = page.getByTestId('fan-chart')
  await expect(chart.getByTestId('fan-ghost')).toHaveCount(1)
  await chart.getByTestId('year-change').tap()
  const bars = chart.getByTestId('year-differences')
  const preview = bars.locator('.ws-difference-preview')
  await bars.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const box = (await bars.boundingBox())!
  const y = Math.round(box.y + box.height / 2)
  await page.mouse.move(Math.round(box.x + box.width * 0.33), y)
  await expect(preview).toContainText('Age 66')
  // Some WebKit releases only report movement through absolute coordinates.
  await bars.dispatchEvent('pointermove', {
    pointerType: 'mouse',
    clientX: Math.round(box.x + box.width * 0.65),
    clientY: y,
    movementX: 0,
    movementY: 0,
  })
  await expect(preview).toContainText('Age 78')
  await expect(bars).toHaveAttribute('aria-valuenow', '61')
  await page.mouse.move(0, 0)
  await expect(preview).toHaveCount(0)
})
