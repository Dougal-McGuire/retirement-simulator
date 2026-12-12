import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  sectionHeading,
  test,
} from './helpers/workspace'

test('the chosen year links the chart and the ledger, without editing the plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page, '/de/simulation')

  const chart = page.getByTestId('fan-chart')
  const plot = chart.getByRole('slider', { name: /Vermögen/ })
  await expect(plot).toHaveAttribute('aria-valuenow', '60')
  await plot.press('Home')
  await expect(plot).toHaveAttribute('aria-valuenow', '55')
  await expect(chart.getByTestId('previous-year')).toBeDisabled()
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await expect(chart.getByTestId('next-year')).toBeDisabled()
  await plot.press('ArrowLeft')
  await expect(plot).toHaveAttribute('aria-valuenow', '89')
  await chart.getByTestId('previous-year').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '88')
  // The reader uses the series behind the accessible table, in either unit.
  const row = chart.getByTestId('fan-table').locator('tbody tr').filter({ hasText: /^88/ })
  const median = chart.getByTestId('year-median')
  const nominal = await row.locator('.ws-chart-table-strong').textContent()
  await expect(median).toHaveText(nominal!)
  await page.getByTestId('display-toggle').getByRole('radio').nth(1).click()
  await expect(median).not.toHaveText(nominal!)
  await expect(median).toHaveText((await row.locator('.ws-chart-table-strong').textContent())!)
  await expect(plot).toHaveAttribute('aria-valuenow', '88')
  await expect(chart.getByTestId('year-cashflow')).toHaveAccessibleName(/Geldfluss.*88/)
  await chart.getByTestId('year-cashflow').click()

  await expect(sectionHeading(page, 'cashflow')).toBeFocused()
  const ledger = page.getByTestId('cashflow-ledger')
  const select = ledger.getByTestId('cashflow-year-select')
  await expect(select).toHaveValue('88')
  await ledger.getByTestId('next-year').click()
  await expect(select).toHaveValue('89')
  await ledger.getByTestId('next-year').click()
  await expect(select).toHaveValue('90')
  await expect(ledger.getByTestId('next-year')).toBeDisabled()
  await select.selectOption('retirement')
  await expect(select).toHaveValue('retirement')
  await select.selectOption('67')
  await page.getByTestId('section-link-result').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '67')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('tapping the plot keeps that year visible on a small touch screen', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 720 }, hasTouch: true })
  try {
    await gotoWorkspace(page, '/en/simulation')
    const plot = page.getByTestId('fan-chart').getByRole('slider')
    await expect(plot).toBeVisible()
    const box = (await plot.boundingBox())!
    await page.touchscreen.tap(box.x + (box.width * 12) / 35, box.y + box.height * 0.6)
    await expect(plot).toHaveAttribute('aria-valuenow', '67')
    await expect(page.getByTestId('year-cashflow')).toHaveAccessibleName(/67/)
    await expectNoHorizontalOverflow(page)
    await page.getByTestId('year-cashflow').tap()
    await expect(page.getByTestId('cashflow-year-select')).toHaveValue('67')
    await expectNoHorizontalOverflow(page)
  } finally {
    await page.close()
  }
})

test('switches between a plot and a table at the chosen year without displacing the reader', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page, '/de/simulation')
  const chart = page.getByTestId('fan-chart')
  const toggle = chart.getByTestId('fan-table-toggle')
  const picker = chart.getByRole('combobox', { name: 'Alter im Diagramm' })
  await expect(toggle).toBeVisible()
  await picker.selectOption('87')
  const median = chart.getByTestId('year-median')
  const amount = await median.textContent()
  const top = (await median.boundingBox())!.y
  await toggle.click()
  const table = chart.getByTestId('fan-table')
  const selected = table.locator('tbody tr[aria-current="true"]')
  await expect(selected).toBeInViewport({ ratio: 0.95 })
  await expect(selected).toContainText(amount!)
  expect((await median.boundingBox())!.y).toBeCloseTo(top, 0)
  await selected.getByRole('button').press('ArrowDown')
  await expect(selected.getByRole('button')).toBeFocused()
  await expect(picker).toHaveValue('88')
  await expect(median).not.toHaveText(amount!)
  await toggle.click()
  await expect(table).toBeHidden()
  await expect(chart.getByRole('slider')).toHaveAttribute('aria-valuenow', '88')
  await picker.selectOption('follow')
  await expect(chart.getByRole('slider')).toHaveAttribute('aria-valuenow', '60')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await page.setViewportSize({ width: 320, height: 740 })
  const yLabels = chart.locator('.ws-chart-ylabel')
  const overlaps = await yLabels.evaluateAll((labels) => {
    const markers = document.querySelectorAll('.ws-fan-marker')
    return labels.some((label) =>
      [...markers].some((marker) => {
        const a = label.getBoundingClientRect()
        const b = marker.getBoundingClientRect()
        return (
          Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
          Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
        )
      })
    )
  })
  expect(overlaps).toBe(false)
  await toggle.click()
  await expect(selected.getByRole('button')).toBeInViewport()
  expect(await table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await expect(table.getByRole('columnheader', { name: 'P10' })).toBeVisible()
  await expect(table.getByRole('columnheader', { name: 'P90' })).toBeVisible()
  await chart.getByRole('button', { name: 'P20–P80' }).click()
  await expect(table.getByRole('columnheader', { name: 'P20' })).toBeVisible()
  await expect(table.getByRole('columnheader', { name: 'P80' })).toBeVisible()
  await expect(selected.getByRole('button')).toBeInViewport()
  await expectNoHorizontalOverflow(page)
})

test('the first withdrawal figure opens the corridor even after using a different withdrawal tab', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-age').click()
  await page.getByTestId('section-link-result').click()
  await page.locator('[data-fact="draw"] button').click()
  await expect(page.getByTestId('withdrawal-tab-corridor')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('withdrawal-planner-stats')).toBeInViewport()
})
