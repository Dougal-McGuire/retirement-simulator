import { expect, readPersistedState, test, waitForResults } from './helpers/workspace'

test('the two landing examples describe the households and sample sizes the app opens', async ({
  page,
}) => {
  await page.goto('/en')
  const chart = page.getByTestId('landing-fan')
  const plot = chart.getByRole('slider')
  const values = page.locator('#lp-balances strong')
  const sample = page.getByTestId('landing-sample')
  await expect(page.getByTestId('landing-default')).toHaveAttribute('aria-pressed', 'true')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await expect(sample).toContainText('90.9%')
  await expect(sample).toContainText('at least 99% of spending each year')
  await expect(sample).toContainText('91%')
  await expect(chart).toContainText('€630,000')
  const before = await readPersistedState(page)
  await page.getByTestId('landing-demo').click()
  await expect(plot).toHaveAttribute('aria-valuemin', '52')
  await expect(plot).toHaveAttribute('aria-valuenow', '92')
  await expect(sample).toContainText('82.7%')
  await expect(sample).toContainText('81.4%')
  await expect(sample).toContainText('at least 99% of spending each year')
  await expect(chart).toContainText('€820,000')
  await expect(chart).toContainText('€150,000')
  await expect(values).toHaveText(['€188k', '€1.26M', '€3.22M'])
  expect(await readPersistedState(page)).toEqual(before)
  await page.getByTestId('explore-example-plan').first().click()
  await waitForResults(page)
  const opened = await readPersistedState(page)
  expect(opened?.working).toMatchObject({
    currentAge: 52,
    retirementAge: 62,
    currentAssets: 820000,
    legacyTargetReal: 150000,
    simulationRuns: 500,
  })
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /^81\.4/)
})

test('chart gestures, milestone shortcuts and euro basis stay in sync without editing plans', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en')
  const chart = page.getByTestId('landing-fan')
  const plot = chart.getByRole('slider')
  const median = page.locator('#lp-balances strong').nth(1)
  await expect(page.getByTestId('landing-retire')).toBeEnabled()
  await page.getByTestId('landing-retire').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '60')
  await page.getByTestId('landing-pension').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '67')
  const nominal = await median.innerText()
  await page.getByTestId('landing-real').click()
  await expect(median).not.toHaveText(nominal)
  await expect(plot).toHaveAttribute('aria-valuenow', '67')
  await page.getByTestId('landing-nominal').click()
  await expect(median).toHaveText(nominal)
  await page.getByTestId('landing-demo').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '67')
  await plot.scrollIntoViewIfNeeded()
  const bounds = (await plot.boundingBox())!
  await plot.click({ position: { x: bounds.width * 0.75, y: bounds.height * 0.6 } })
  await expect(plot).toHaveAttribute('aria-valuenow', '82')
  await expect(page.getByRole('heading', { name: 'Assets at age 82' })).toBeVisible()
  await plot.press('ArrowLeft')
  await expect(plot).toHaveAttribute('aria-valuenow', '81')
  await page.getByTestId('landing-end').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '92')
  await page.getByTestId('landing-default').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await expect(median).toHaveText('€1.12M')
})

test('the German landing controls and headline fit from a small phone to landscape tablet', async ({
  page,
}) => {
  await page.goto('/de')
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByTestId('landing-demo')).toBeEnabled()
  for (const width of [320, 375, 768, 1024, 1194, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    await page.getByTestId(width % 2 ? 'landing-default' : 'landing-demo').click()
    const issues = await page.evaluate(() => {
      const title = document.querySelector('h1 span')!
      const range = document.createRange()
      range.selectNodeContents(title)
      const problems: string[] = []
      if (range.getClientRects().length !== 1) problems.push('headline')
      if (document.documentElement.scrollWidth > innerWidth) problems.push('page')
      for (const el of document.querySelectorAll<HTMLElement>(
        '.lp-figure button,.lp-figure select,.lp-outcomes strong,.lp-figure [role=slider]'
      )) {
        if (!el.getClientRects().length) continue
        if (el.scrollWidth > el.clientWidth + 2 && el.getAttribute('role') !== 'slider')
          problems.push(el.className)
        if (parseFloat(getComputedStyle(el).borderTopLeftRadius) > 2) problems.push('corners')
      }
      return problems
    })
    expect(issues, `width ${width}`).toEqual([])
  }
})

test('the header opens the simulator directly, while the planning action starts setup', async ({
  page,
}) => {
  await page.goto('/en')
  const launch = page.getByTestId('landing-cta-launch')
  await expect(launch).toHaveAttribute('href', '/en/simulation')
  await expect(
    page.getByRole('main').getByRole('link', { name: /Start planning/ })
  ).toHaveAttribute('href', '/en/setup')
  await launch.click()
  await waitForResults(page)
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /^91(\.0+)?$/)
})

test('before hydration the preview keeps its values and exposes no inactive controls as usable', async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false })
  try {
    await page.goto('/en')
    const preview = page.getByTestId('landing-fan')
    await expect(page.locator('#lp-balances strong')).toHaveText(['€28k', '€1.12M', '€5.16M'])
    await expect(preview.getByRole('slider')).toBeDisabled()
    await expect(preview.getByRole('combobox')).toBeDisabled()
    await expect(preview.locator('button:enabled')).toHaveCount(0)
  } finally {
    await page.close()
  }
})
