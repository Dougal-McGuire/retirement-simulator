import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  test,
  waitForScrollSettled,
} from './helpers/workspace'

test('retirement and pension shortcuts keep the cash-flow year, real amounts and result chart in sync', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#cashflow')
  const year = page.getByTestId('cashflow-year-select')
  const chart = page.getByTestId('cashflow-bars')
  const readout = page.getByTestId('cashflow-value')
  await expect(year).toHaveValue('60')
  await expect(chart).toHaveAttribute('aria-valuenow', '60')
  await expect(chart).toHaveAccessibleName(/Depotentnahme/)
  const retirement = page.getByTestId('cashflow-retirement')
  await expect(retirement).toHaveAccessibleName(/Ruhestand\s*60/)
  await expect(page.getByTestId('cashflow-pension')).toHaveAccessibleName(/Rente\s*67/)
  await expect(page.getByTestId('cashflow-sum')).toHaveAccessibleName('Summe')
  await expect(retirement).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('cashflow-pension').click()
  await expect(year).toHaveValue('67')
  await expect(chart).toHaveAttribute('aria-valuenow', '67')
  const nominal = await readout.innerText()
  await expect(
    page.getByTestId('cashflow-sankey-in').locator('[data-node="withdrawal"]')
  ).toContainText(nominal)
  await page.getByTestId('display-toggle').getByRole('radio').nth(1).click()
  await expect(readout).not.toHaveText(nominal)
  await expect(chart).toHaveAttribute('aria-valuenow', '67')
  await chart.press('ArrowRight')
  await expect(year).toHaveValue('68')
  await chart.press('Home')
  await expect(year).toHaveValue('55')
  await chart.press('End')
  await expect(year).toHaveValue('90')
  await page.getByTestId('cashflow-sum').click()
  await expect(year).toHaveValue('retirement')
  await expect(chart).toBeHidden()
  await expect(page.getByTestId('cashflow-sum-heading')).toBeVisible()
  await retirement.click()
  await expect(year).toHaveValue('60')
  await chart.press('PageUp')
  await page.getByTestId('section-link-result').click()
  await expect(page.getByTestId('fan-chart').getByRole('slider')).toHaveAttribute(
    'aria-valuenow',
    '65'
  )
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('tapping the annual bars selects a year without editing the plan on a narrow phone', async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true })
  try {
    await gotoWorkspace(page, '/en/simulation#cashflow')
    const plot = page.getByTestId('cashflow-bars')
    await expect(plot).toBeInViewport()
    const size = await plot.boundingBox()
    await plot.tap({ position: { x: (size!.width * (70 - 55 + 0.5)) / 36, y: 22 } })
    await expect(page.getByTestId('cashflow-year-select')).toHaveValue('70')
    await expect(plot).toHaveAttribute('aria-valuenow', '70')
    await page.getByTestId('cashflow-measure').selectOption('incomeGross')
    await expect(page.getByTestId('cashflow-value')).toHaveText('€60,000')
    await expect(plot).toHaveAttribute('aria-valuetext', /70.*60,000/)
    await page.getByTestId('cashflow-sum').tap()
    await expect(page.getByTestId('cashflow-year-select')).toHaveValue('retirement')
    await expectNoHorizontalOverflow(page)
    await page.getByTestId('cashflow-retirement').tap()
    await expect(page.getByTestId('cashflow-value')).toHaveText('€0')
    await expect(page.getByTestId('command-save')).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
  } finally {
    await page.close()
  }
})

test('a shortfall stays separate from gross receipts in the phone diagram and ledger', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#cashflow')
  await page.getByTestId('cashflow-year-select').selectOption('85')
  const totals = page.getByTestId('cashflow-table')
  const cash = totals.locator('[data-row=totalIn] td').first()
  const gap = totals.locator('[data-row=shortfall][data-kind=net] td').first()
  const need = totals.locator('[data-row=required] td').first()
  const amount = (text: string) =>
    Number(
      text
        .trim()
        .split('\n')[0]
        .replace(/[^0-9]/g, '')
    )
  await expect(need).toBeVisible()
  const received = amount(await cash.innerText())
  const missing = amount(await gap.innerText())
  expect(missing).toBeGreaterThan(0)
  expect(Math.abs(amount(await need.innerText()) - received - missing)).toBeLessThanOrEqual(1)
  await expect(page.getByTestId('cashflow-sankey-in')).toContainText(
    (await cash.innerText()).split('\n')[0]
  )
  await expect(page.getByTestId('cashflow-sankey-out')).toContainText(
    (await need.innerText()).split('\n')[0]
  )
  await expectNoHorizontalOverflow(page)
})

test('every year keeps its age and headings on screen and returns focus to the diagram', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation#cashflow')
  const year = page.getByTestId('cashflow-year-select')
  await year.selectOption('82')
  await page.getByTestId('cashflow-measure').selectOption('closingAssets')
  await page.getByTestId('cashflow-show-years').click()
  const region = page.getByRole('region', { name: 'Alle Jahre anzeigen' })
  const selected = region.locator('tr[data-selected]')
  await expect(selected.getByRole('button')).toBeFocused()
  await waitForScrollSettled(page)
  await expect(selected.getByRole('button')).toBeInViewport({ ratio: 0.95 })
  await expect(selected.getByRole('cell').last()).toBeInViewport({ ratio: 0.95 })
  await expect(selected.getByRole('cell').last()).toHaveText(
    await page.getByTestId('cashflow-value').innerText()
  )
  await region.evaluate((el) =>
    el.scrollTo({ left: el.scrollWidth, top: el.scrollHeight, behavior: 'instant' })
  )
  const last = region.getByRole('button', { name: 'Alter 90 im Diagramm zeigen' })
  await expect(last).toBeInViewport({ ratio: 0.95 })
  await expect(region.getByRole('columnheader').last()).toBeInViewport({ ratio: 0.95 })
  await expect(region.getByRole('columnheader').first()).toBeInViewport({ ratio: 0.95 })
  await last.click()
  await expect(year).toHaveValue('90')
  await expect(year).toBeFocused()
  await waitForScrollSettled(page)
  await expect(year).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
})

test('small phone tables move by whole columns, with the age pinned', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#cashflow')
  await page.getByTestId('cashflow-show-years').click()
  const region = page.getByRole('region', { name: 'Alle Jahre anzeigen' })
  const previous = page.getByTestId('cashflow-columns-back')
  const next = page.getByTestId('cashflow-columns-next')
  const visibleCells = () =>
    region.locator('thead th').evaluateAll((cells) => {
      if (!cells.length) return []
      const r = cells[0].closest('[role=region]')!.getBoundingClientRect()
      const age = cells[0].getBoundingClientRect()
      return cells
        .slice(1)
        .map((cell) => cell.getBoundingClientRect())
        .filter((c) => c.right - age.right > 2 && r.right - c.left > 2)
        .map((c) => c.left >= age.right - 2 && c.right <= r.right + 2)
    })
  await expect(previous).toBeEnabled()
  await expect(next).toBeEnabled()
  await expect.poll(visibleCells).toEqual([true, true])
  await previous.click()
  await expect.poll(visibleCells).toEqual([true, true])
  await previous.click()
  await expect(previous).toBeDisabled()
  await expect(region.getByRole('columnheader').nth(1)).toBeInViewport({ ratio: 0.95 })
  await next.click()
  await expect(previous).toBeEnabled()
  await expect.poll(visibleCells).toEqual([true, true])
  await expectNoHorizontalOverflow(page)
})

test('the first and last labels never obscure the year under the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#cashflow')
  for (const year of ['56', '57', '89', '88']) {
    await page.getByTestId('cashflow-year-select').selectOption(year)
    const ticks = page.getByTestId('cashflow-bars').locator('.cf-axis-label')
    await expect(ticks.filter({ hasText: year })).toBeVisible()
    const hasOverlap = await ticks.evaluateAll((els) => {
      const bounds = els.map((el) => el.getBoundingClientRect()).sort((a, b) => a.left - b.left)
      return bounds.some((r, i) => i > 0 && bounds[i - 1].right > r.left)
    })
    expect(hasOverlap).toBe(false)
  }
})

test('the first pension year follows payments that are actually switched on', async ({ page }) => {
  // Two recalculations and a panel jump take over 30 s on a busy iPad WebKit runner.
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page, '/de/simulation#cashflow')
  await openPanel(page, 'flows')
  const pension = page.getByTestId('cashflow-pension')
  await expect(pension).toHaveText(/67/)
  const list = page.locator('#plan-editor-expenses')
  const row = list.getByTestId('cashflow-row-pension-statutory')
  await row.locator('[data-row-action=edit]').click()
  await list.locator('#cashflow-start-pension-statutory').fill('64')
  await list.getByTestId('cashflow-save-pension-statutory').click()
  await expect(pension).toHaveText(/64/)
  await pension.click()
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('64')
  await row.getByRole('switch').click()
  await expect(page.getByTestId('cashflow-disabled-flows')).toBeVisible()
  await expect(pension).toHaveCount(0)
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('64')
  await expectNoHorizontalOverflow(page)
})

test('the selected closing balance stays in view after rotating the tablet', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation#cashflow')
  await page.getByTestId('cashflow-year-select').selectOption('81')
  await page.getByTestId('cashflow-measure').selectOption('closingAssets')
  await page.getByTestId('cashflow-show-years').click()
  const region = page.getByRole('region', { name: 'Show every year' })
  const selected = region.locator('tr[data-selected]')
  await expect(selected.getByRole('button')).toBeFocused()
  for (const viewport of [
    { width: 834, height: 1194 },
    { width: 1194, height: 834 },
    { width: 768, height: 1024 },
    { width: 1180, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    await waitForScrollSettled(page)
    await expect(selected.getByRole('cell').last()).toBeInViewport({ ratio: 0.95 })
    await expect(selected.getByRole('button')).toBeFocused()
    await expect(selected.getByRole('button')).toHaveText('81')
    await expect(selected.getByRole('button')).toBeInViewport({ ratio: 0.95 })
    await expectNoHorizontalOverflow(page)
  }
})

test('voice controls can match the visible shortcuts, names and amounts in the German diagram', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page, '/de/simulation#cashflow')
  await page.getByTestId('cashflow-pension').click()
  await page.getByTestId('cashflow-expand-all').click()
  await expect(page.locator('#cashflow g[data-node="pension:pension-statutory"]')).toBeVisible()
  await page.addScriptTag({
    path: process.env.AXE_CORE_PATH ?? require.resolve('axe-core/axe.min.js'),
  })
  const violations = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import('axe-core') }
    const result = await axe.run('#cashflow', {
      runOnly: { type: 'rule', values: ['label-content-name-mismatch'] },
    })
    return result.violations.flatMap((v) => v.nodes.map((n) => n.target))
  })
  expect(violations).toEqual([])
})
