import { expect, test } from '@playwright/test'

test('server-rendered dashboard never announces a sample success rate as the user result', async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  try {
    await page.goto('/en/simulation')
    const verdict = page.getByTestId('verdict')
    await expect(verdict).toBeVisible()
    await expect(verdict).not.toContainText(/\d+ of 100 paths/)
  } finally {
    await page.close()
  }
})

test('landing page explains the displayed percentile amounts in both languages', async ({
  page,
}) => {
  for (const locale of ['en', 'de']) {
    await page.goto('/' + locale)
    const spread = page.locator('main section').filter({
      has: page
        .getByRole('listitem')
        .filter({ hasText: locale === 'en' ? '90th percentile' : '90. Perzentil' }),
    })
    await expect(spread.getByText(/186/)).toBeVisible()
  }
})

test('the preview follows the selected age and returns to the terminal balances', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/en')
  const age = page.getByRole('slider', { name: 'Explore balances by age' })
  const values = page.locator('#lp-balances strong')
  await expect(age).toBeEnabled()
  await expect(values).toHaveText(['€28k', '€1.12M', '€5.16M'])
  await age.press('Home')
  await expect(page.getByRole('heading', { name: 'Assets at age 55' })).toBeVisible()
  await expect(values).toHaveText(['€603k', '€715k', '€842k'])
  await age.press('ArrowRight')
  await expect(age).toHaveAttribute('aria-valuetext', 'Age 56, median €811k')
  await age.press('End')
  await expect(values).toHaveText(['€28k', '€1.12M', '€5.16M'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
