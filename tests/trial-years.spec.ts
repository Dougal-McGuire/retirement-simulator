import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
  openSection,
  waitForResults,
} from './helpers/workspace'

test.use({ hasTouch: true })

test('the planned, inspected and listed ages refer to the same calendar as the chart', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-age').tap()
  const planner = page.getByTestId('retirement-age-planner')
  const chart = planner.getByTestId('age-comparison-chart')
  const pick = planner.getByTestId('age-selection')
  const planned = planner.getByTestId('age-planned')
  const readout = planner.getByTestId('age-inspected')
  const year = await page.evaluate(() => new Date().getFullYear())
  await expect(planner.getByRole('table')).toBeVisible({ timeout: 90000 })
  const before = await readPersistedState(page)
  await expect(planned.locator('.ws-calendar-year')).toHaveText(String(year + 5))
  const box = await pick.boundingBox()
  expect(box!.height).toBeGreaterThanOrEqual(44)
  for (const age of [55, 64, 90]) {
    const expected = String(year + age - 55)
    await pick.selectOption(String(age))
    await expect(chart).toHaveAttribute('aria-valuenow', String(age))
    await expect(chart).toHaveAttribute('aria-valuetext', new RegExp(expected))
    await expect(readout.locator('.ws-calendar-year')).toHaveText(expected)
    await expect(pick.locator('option:checked')).toContainText(expected)
    const row = planner.locator(`tbody tr[data-age="${age}"]`)
    await expect(row.locator('th .ws-calendar-year')).toHaveText(expected)
    await expect(row.locator('th')).toHaveAccessibleDescription(expected)
    await expectNoHorizontalOverflow(page)
  }
  // The widest native option must not stretch the transparent select on rotation.
  await page.setViewportSize({ width: 1194, height: 834 })
  const picker = readout.locator('.age-pick')
  await expect
    .poll(() => picker.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await chart.press('ArrowLeft')
  await expect(readout.locator('.ws-calendar-year')).toHaveText(String(year + 34))
  await expect(planned.locator('.ws-calendar-year')).toHaveText(String(year + 5))
  expect(await readPersistedState(page)).toEqual(before)
})

test('the combined trial converts its own plan ages and keeps the reference age and date unchanged', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await page.goto('/en')
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  await openSection(page, 'levers')
  await page.getByTestId('combine-levers').tap()
  const panel = page.getByTestId('combined-impact')
  const trigger = panel.getByTestId('trial-retirement-age')
  const date = panel.locator('.ws-calendar-year')
  const year = await page.evaluate(() => new Date().getFullYear())
  const before = await readPersistedState(page)
  await expect(date).toHaveText(String(year + 12))
  await trigger.selectOption('58')
  await expect(date).toHaveText(String(year + 6))
  await expect(trigger.locator('option:checked')).toContainText(String(year + 6))
  await trigger.selectOption('62')
  await expect(date).toHaveText(String(year + 10))
  await expect(trigger.locator('option:checked')).toContainText(String(year + 10))
  await expect(panel.getByTestId('combine-laterRetirement')).not.toBeChecked()
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('planned and inspected ages keep their amounts aligned on the narrowest English phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-age').click()
  const planned = page.getByTestId('age-planned')
  const inspected = page.getByTestId('age-inspected')
  await expect(planned.getByTestId('age-success')).toBeVisible({ timeout: 90000 })
  const top = async (side: typeof planned) =>
    (await side.getByTestId('age-success').boundingBox())!.y
  expect(Math.abs((await top(planned)) - (await top(inspected)))).toBeLessThanOrEqual(1)
  await expectNoHorizontalOverflow(page)
})
