import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  holdRun,
  nudgeLever,
  openPanel,
  openSection,
  readPersistedState,
  sectionHeading,
  test,
  waitForResults,
} from './helpers/workspace'

function coverage(page: Page) {
  const dialog = page.getByTestId('coverage-details')
  const head = page.getByTestId('coverage-head')
  const dock = page.getByTestId('coverage-dock')
  const chart = dialog.getByRole('slider')
  const age = dialog.getByTestId('coverage-age')
  const current = dialog.getByTestId('coverage-current')
  const saved = dialog.getByTestId('coverage-saved')
  const link = dialog.getByTestId('coverage-cashflow')
  return { dialog, head, dock, chart, age, current, saved, link }
}

test('the age opens exact coverage through that year; inspection and Escape leave the asset chart and plan alone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const { dialog, head, chart, age, current, saved } = coverage(page)
  const before = await readPersistedState(page)
  const fan = page.getByTestId('fan-chart').getByRole('slider')
  await fan.press('ArrowRight')
  const inspected = await fan.getAttribute('aria-valuenow')
  await expect(head).toHaveAccessibleName(/90\+/)
  await head.click()
  await expect(dialog.getByRole('heading').first()).toBeFocused()
  await expect(chart).toHaveAttribute('aria-valuenow', '90')
  await expect(current).toContainText('455 of 500')
  await expect(current).toContainText('91%')
  await expect(dialog).toContainText('90+')
  await expect(dialog).toContainText('more than 1%')
  await expect(dialog.getByTestId('coverage-cumulative')).toHaveText('45 of 500')
  await expect(saved).toHaveCount(0)
  await chart.press('Home')
  await expect(age).toHaveValue('55')
  await expect(current).toContainText('500 of 500')
  await expect(current).toContainText('100%')
  await expect(dialog.getByTestId('previous-year')).toBeDisabled()
  await chart.press('ArrowRight')
  await expect(age).toHaveValue('56')
  await dialog.getByTestId('coverage-first').click()
  const firstAge = Number(await age.inputValue())
  expect(firstAge).toBeGreaterThan(55)
  await expect(dialog.getByTestId('coverage-new')).toContainText(/[1-9]/)
  await dialog.getByTestId('previous-year').click()
  await expect(current).toContainText('500 of 500')
  await age.selectOption('67')
  await expect(chart).toHaveAttribute('aria-valuenow', '67')
  await page.keyboard.press('Escape')
  await expect(head).toBeFocused()
  await expect(fan).toHaveAttribute('aria-valuenow', inspected!)
  expect(await readPersistedState(page)).toEqual(before)
})

test.describe('Touch', () => {
  test.use({ hasTouch: true })
  test('the compact dock opens a touch chart and hands just the chosen age to Cash flow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 })
    await gotoWorkspace(page, '/de/simulation')
    await openSection(page, 'withdrawal')
    const { dialog, dock, chart, age, link } = coverage(page)
    await expect(dock).toBeInViewport()
    const rect = await dock.boundingBox()
    expect(rect!.width).toBeGreaterThanOrEqual(44)
    expect(rect!.height).toBeGreaterThanOrEqual(44)
    const before = await readPersistedState(page)
    await dock.tap()
    await expect(dialog).toBeVisible()
    await expect(chart).toHaveAttribute('aria-valuenow', '90')
    await expectNoHorizontalOverflow(page)
    await chart.scrollIntoViewIfNeeded()
    const box = await chart.boundingBox()
    // The actual line and markers end exactly at the plot edges.
    await page.touchscreen.tap(box!.x, box!.y + box!.height / 2)
    await expect(age).toHaveValue('55')
    await page.touchscreen.tap(box!.x + box!.width, box!.y + box!.height / 2)
    await expect(age).toHaveValue('90')
    await page.touchscreen.tap(box!.x + (box!.width * 12) / 35, box!.y + box!.height / 2)
    await expect(age).toHaveValue('67')
    await expect(link).toHaveAccessibleName(/67/)
    await expect(link).toBeInViewport({ ratio: 1 })
    await link.tap()
    await expect(dialog).toHaveCount(0)
    await expect(sectionHeading(page, 'cashflow')).toBeFocused()
    await expect(page.getByTestId('cashflow-year-select')).toHaveValue('67')
    expect(await readPersistedState(page)).toEqual(before)
  })
})

test('a later horizon never borrows a saved result beyond its last age', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const horizon = page.locator('#editor-endAge')
  await horizon.fill('105')
  await horizon.blur()
  await expect(page.getByTestId('end-age-change').first()).toContainText('105')
  const { head, age, saved, current, dialog } = coverage(page)
  await head.click()
  await age.selectOption('105')
  const shared = dialog.getByTestId('coverage-shared')
  await expect(shared).toContainText('90')
  await expect(saved).not.toContainText('455 of 500')
  await expect(dialog.getByTestId('coverage-delta')).toHaveCount(0)
  const plot = dialog.getByRole('slider')
  const outside = (await plot.boundingBox())!
  await shared.click()
  await expect(age).toHaveValue('90')
  await expect(saved).toContainText('455 of 500')
  await expect(current).toContainText('of 500')
  await expect(dialog.getByTestId('coverage-delta')).toBeVisible()
  await expect(dialog.getByTestId('coverage-saved-line')).toHaveCount(1)
  await expect(age).toBeFocused()
  expect(Math.abs((await plot.boundingBox())!.y - outside.y)).toBeLessThan(2)
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(dialog.getByTestId('coverage-close')).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByTestId('coverage-cashflow')).toBeInViewport({ ratio: 1 })
  await expect(dialog).toHaveJSProperty('scrollLeft', 0)
  await expectNoHorizontalOverflow(page)
  await dialog.getByTestId('coverage-close').click()
  await expect(dialog).toHaveCount(0)
  await expect(horizon).toHaveValue('105')
})

test('historical paths, zero gaps and a saved Monte Carlo comparison use their own denominators', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await openPanel(page, 'savings')
  const amount = page.locator('#editor-currentAssets')
  await amount.fill('25000000')
  await amount.blur()
  const { head, current, saved, dialog } = coverage(page)
  await head.click()
  await expect(current).toContainText('125 of 125', { timeout: 30000 })
  await expect(current).toContainText('100%')
  await expect(saved).toContainText('455 of 500')
  await expect(dialog.getByTestId('coverage-first')).toHaveCount(0)
  await expect(dialog.getByTestId('coverage-delta')).toContainText('+9')
})

test('if all paths miss in one year, that first age is distinct from a later zero', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'savings')
  for (const key of ['currentAssets', 'annualSavings']) {
    const field = page.locator('#editor-' + key)
    await field.fill('0')
    await field.blur()
  }
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /^0(\.0+)?$/, {
    timeout: 30000,
  })
  const { head, current, dialog, chart, age } = coverage(page)
  await head.click()
  await expect(current).toContainText('0 of 500')
  await expect(current).toContainText('0%')
  await expect(dialog.getByTestId('coverage-new')).toHaveText('500')
  await expect(dialog.getByTestId('coverage-meaning')).toContainText(await age.inputValue())
  await chart.press('ArrowRight')
  await expect(dialog.getByTestId('coverage-new')).toHaveText('0')
  await expect(current).toContainText('0 of 500')
})

test('coverage for the second example excludes its separate legacy goal', async ({ page }) => {
  await page.goto('/en')
  await page.getByTestId('landing-demo').click()
  await page.getByTestId('explore-example-plan').first().click()
  await waitForResults(page)
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /^81\.4/)
  const { head, dialog, current } = coverage(page)
  await head.click()
  await expect(dialog.getByTestId('coverage-bequest')).toContainText('€150,000')
  const rate = Number(await current.getAttribute('data-rate'))
  expect(rate).toBeGreaterThan(81.4)
})

test('opening during a recalculation never presents the old curve as the draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  const run = await holdRun(page, 61)
  await nudgeLever(page)
  await run.held()
  const { head, dialog, current, saved } = coverage(page)
  await head.click()
  await expect(dialog.getByRole('status')).toBeVisible()
  await expect(current).toHaveCount(0)
  await run.release()
  await expect(current).toContainText('of 500')
  await expect(saved).toContainText('455 of 500')
})

test.describe('Landscape', () => {
  test.use({ hasTouch: true })

  test('the original age and both dialog actions stay reachable after rotating into a short screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await gotoWorkspace(page, '/de/simulation')
    await openSection(page, 'withdrawal')
    const { dock, dialog, age, link } = coverage(page)
    await expect(dock).toBeInViewport()
    await page.setViewportSize({ width: 568, height: 320 })
    await expect(dock).toBeInViewport({ ratio: 0.99 })
    await expect(page.getByTestId('dock-chart')).toBeInViewport()
    await expect(page.locator('.ws-dock-context a')).toBeInViewport()
    await dock.tap()
    await expect(age).toHaveValue('90')
    await expect(link).toBeInViewport({ ratio: 0.99 })
    const close = dialog.getByTestId('coverage-close')
    await expect(close).toBeInViewport({ ratio: 0.99 })
    await dialog.getByTestId('coverage-first').tap()
    await expect(age).toHaveValue('66')
    await close.tap()
    await expect(dock).toBeFocused()
    for (const width of [530, 529, 375, 320]) {
      await page.setViewportSize({ width, height: 320 })
      await expect(dock).toBeInViewport({ ratio: 0.99 })
      await expect(page.locator('.ws-dock-context a')).toBeInViewport()
      await expect
        .poll(() =>
          dock.evaluate((button) => {
            const bounds = button.getBoundingClientRect()
            const previous = document.querySelector('.ws-dock-end')!.getBoundingClientRect()
            const next = document.querySelector('.ws-dock-context')!.getBoundingClientRect()
            return (
              previous.right <= bounds.left &&
              bounds.right <= next.left &&
              bounds.height >= 44 &&
              bounds.width >= 44
            )
          })
        )
        .toBe(true)
      await expectNoHorizontalOverflow(page)
    }
  })
})
