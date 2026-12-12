import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  sectionHeading,
  test,
} from './helpers/workspace'

// Delay only scripts that were not needed for the result. Stop the delay
// in finally, including on an assertion failure, so the browser can close.
async function pauseScripts(page: Page) {
  let release!: () => void
  const ready = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/_next/static/chunks/**', async (route) => {
    if (route.request().resourceType() === 'script') await ready
    await route.continue()
  })
  return release
}

test('a reader can leave a loading cash flow and return to the requested ledger year', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const fan = page.getByTestId('fan-chart')
  await fan.getByRole('slider').press('End')
  await expect(fan.getByTestId('year-cashflow')).toHaveAccessibleName(/90/)
  const resume = await pauseScripts(page)
  try {
    await fan.getByTestId('year-cashflow').click()
    await expect(sectionHeading(page, 'cashflow')).toBeFocused()
    await expect(page.getByTestId('loading-cashflow')).toBeVisible()
    await page.getByTestId('section-link-result').click()
    await expect(fan.getByRole('slider')).toHaveAttribute('aria-valuenow', '90')
  } finally {
    resume()
  }
  await page.getByTestId('section-link-cashflow').click()
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('90')
  await expect(page.getByTestId('loading-cashflow')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('slower comparison and age views stay independent and the corridor remains usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const tabs = page.getByTestId('withdrawal-tabs')
  const tab = (which: string) => tabs.getByTestId('withdrawal-tab-' + which)
  await expect(page.getByTestId('spending-corridor-chart')).toBeVisible()
  const release = await pauseScripts(page)
  try {
    await tab('corridor').press('ArrowRight')
    await expect(tab('compare')).toBeFocused()
    const message = page.getByTestId('loading-compare').getByRole('status')
    await expect(message).toHaveText('Ansicht wird geladen …')
    await expect(message).toBeInViewport({ ratio: 1 })
    await expect.poll(async () => (await message.boundingBox())?.height).toBeGreaterThanOrEqual(16)
    await tab('compare').press('ArrowRight')
    await expect(tab('age')).toBeFocused()
    await expect(page.getByTestId('loading-age')).toBeVisible()
    await expect(page.getByTestId('loading-compare')).toBeHidden()
    await tab('age').press('ArrowRight')
    await expect(tab('corridor')).toBeFocused()
    await expect(page.getByTestId('withdrawal-planner-stats')).toBeVisible()
    await expectNoHorizontalOverflow(page)
  } finally {
    release()
  }
  await tab('age').click()
  const age = page.getByTestId('age-selection')
  await expect(age).toBeVisible({ timeout: 60000 })
  await age.selectOption('69')
  await tab('compare').click()
  const comparison = page.getByTestId('strategy-compare-table')
  await expect(comparison).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await expect(comparison.locator('tbody tr')).toHaveCount(5)
  await tab('age').click()
  await expect(age).toHaveValue('69')
  await expectNoHorizontalOverflow(page)
})

test('a failed impact module leaves the other views available and supports recovery in place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  let blocked = true
  await page.route('**/_next/static/chunks/**', (route) =>
    blocked && route.request().resourceType() === 'script'
      ? route.abort('failed')
      : route.continue()
  )
  const open = page.getByTestId('section-link-levers')
  await open.click()
  const failure = page.locator('[data-boundary="impact-list"]')
  await expect(failure).toHaveAttribute('data-chunk', 'true', { timeout: 15000 })
  await expect(page.getByTestId('error-screen')).toHaveCount(0)
  await page.getByTestId('section-link-result').click()
  await expect(page.getByTestId('fan-chart')).toBeVisible()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/)
  await open.click()
  blocked = false
  await failure.getByTestId('section-error-retry').click()
  const reload = failure.getByTestId('section-error-reload')
  const list = page.getByTestId('lever-list')
  await expect(list.or(reload)).toBeVisible({ timeout: 15000 })
  if (await reload.isVisible()) {
    await expect(page).toHaveURL(/#levers$/)
    await reload.click()
  }
  await expect(list).toBeVisible({ timeout: 30000 })
  await expect(failure).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('short loading placeholders do not disrupt layout when the viewport changes', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const flow = await pauseScripts(page)
  const open = async (id: string) => {
    const link = page.getByTestId('section-link-' + id)
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await link.tap()
    else await link.click()
  }
  try {
    await open('cashflow')
    await expect(page.getByTestId('loading-cashflow')).toBeVisible()
  } finally {
    flow()
  }
  await expect(page.getByTestId('cashflow-year-select')).toBeVisible()
  const resume = await pauseScripts(page)
  try {
    await open('levers')
    await expect(page.getByTestId('loading-levers')).toBeVisible()
    for (const [width, height, mode] of [
      [760, 834, 'sheet'],
      [761, 834, 'drawer'],
      [1180, 834, 'docked'],
    ] as const) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('.ws-page')).toHaveAttribute('data-panel-mode', mode)
      await expect(page.getByTestId('section-link-levers')).toHaveAttribute(
        'aria-current',
        'location'
      )
      await expectNoHorizontalOverflow(page)
    }
  } finally {
    resume()
  }
  await expect(page.getByTestId('lever-list')).toBeVisible()
  expect(errors).toEqual([])
})
