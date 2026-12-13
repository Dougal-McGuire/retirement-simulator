import type { Page } from '@playwright/test'
import { test, expect, expectNoHorizontalOverflow } from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

async function stored(page: Page) {
  return page.evaluate(() => localStorage.getItem('retirement-simulator-store'))
}

test('setup and results show the same balance for the same number of paths in either euro setting', async ({
  page,
}) => {
  test.slow()
  const { preview, steps, overview } = await setup(page, 'de', 1194, 834)
  const toggle = page.getByTestId('setup-euro')
  const nominal = toggle.getByRole('radio', { name: 'Nominal', exact: true })
  const today = toggle.getByRole('radio', { name: 'Heutige €', exact: true })
  await expect(nominal).toBeChecked()
  await steps.last().tap()
  await page.locator('#simulationRuns-input').fill('123')
  await page.locator('#simulationRuns-input').blur()
  await expect(preview).toContainText('123 Verläufe')
  await expect(preview).toHaveAttribute('aria-busy', 'false')
  const median = page.getByTestId('wizard-live-median')
  const opening = await median.getAttribute('data-value')
  const success = await preview.getAttribute('data-success-rate')
  const chart = preview.getByRole('slider')
  await chart.press('End')
  await expect(chart).toHaveAttribute('aria-valuenow', '90')
  const before = await chart.getAttribute('aria-valuetext')
  await expect(chart).toHaveAttribute('aria-valuetext', /Nominal/)
  const draft = await stored(page)
  await today.tap()
  await expect(today).toBeChecked()
  await expect(chart).toHaveAttribute('aria-valuenow', '90')
  await expect(chart).toHaveAttribute('aria-valuetext', /Heutige/)
  await expect(chart).not.toHaveAttribute('aria-valuetext', before!)
  const real = await median.getAttribute('data-value')
  expect(Number(real)).toBeLessThan(Number(opening))
  await expect(preview).toHaveAttribute('data-success-rate', success!)
  expect(await stored(page)).toBe(draft)
  await overview.tap()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', success!, {
    timeout: 30000,
  })
  const workspace = page.getByTestId('display-toggle')
  await expect(workspace.getByRole('radio').last()).toBeChecked()
  const end = page.getByTestId('end-assets')
  await expect(end).toHaveAttribute('data-value', real!)
  await workspace.getByRole('radio').first().tap()
  await expect(end).toHaveAttribute('data-value', opening!)
  await page.goto('/de/setup')
  await expect(nominal).toBeChecked()
  await expect(median).toHaveAttribute('data-value', opening!)
})

test('changing the display on a small phone keeps the selected chart age and leaves the plan untouched', async ({
  page,
}) => {
  const { preview } = await setup(page, 'en', 320, 740)
  // An untouched example may have no stored plan at all.
  const before = await stored(page)
  const toggle = page.getByTestId('setup-euro')
  const today = toggle.getByRole('radio', { name: "Today's €" })
  await expect(today).toBeVisible()
  const nominal = toggle.getByRole('radio', { name: 'Nominal' })
  await expect(nominal).toBeChecked()
  for (const action of [today, nominal, preview.getByRole('button', { name: 'Show chart' })]) {
    const rect = (await action.boundingBox())!
    expect(rect.width).toBeGreaterThanOrEqual(44)
    expect(rect.height).toBeGreaterThanOrEqual(44)
  }
  await preview.getByRole('button', { name: 'Show chart' }).tap()
  const chart = preview.getByRole('slider')
  await chart.press('ArrowRight')
  await expect(chart).toHaveAttribute('aria-valuenow', '61')
  await nominal.press('ArrowRight')
  await expect(today).toBeFocused()
  await expect(today).toBeChecked()
  await expect(chart).toHaveAttribute('aria-valuenow', '61')
  await expect(chart).toHaveAttribute('aria-valuetext', /Today/)
  await preview.getByRole('button', { name: 'Hide chart' }).tap()
  await expect(page.getByTestId('wizard-plan-context')).not.toHaveAttribute('data-dirty', 'true')
  expect(await stored(page)).toBe(before)
  await expectNoHorizontalOverflow(page)
  await page.reload()
  await expect(today).toBeChecked()
  expect(await stored(page)).toBe(before)
  await expectNoHorizontalOverflow(page)
})
