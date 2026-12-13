import type { Locator, Page } from '@playwright/test'
import {
  expect,
  test,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  openSection,
  openPanel,
  waitForScrollSettled,
} from './helpers/workspace'

test.use({ hasTouch: true })

function proceeds(page: Page) {
  const card = page.getByTestId('spending-corridor-chart')
  const sale = card.getByTestId('corridor-sale')
  const toggle = sale.locator('summary')
  const gross = sale.getByTestId('corridor-sale-gross')
  const net = sale.getByTestId('corridor-sale-net')
  return {
    card,
    sale,
    toggle,
    gross,
    net,
    table: sale.getByRole('table'),
    pick: card.getByRole('combobox'),
    draw: page.locator('[data-fact=draw] button'),
    currency: page.getByTestId('display-toggle'),
  }
}

// The first-sale card rounds annual amounts to whole euros. The detail
// preserves cents. The default example makes its first sale at retirement.
async function assertAgainstLedger(page: Page, table: Locator) {
  const read = async (locator: Locator) =>
    Number((await locator.innerText()).replace(/[.€\s]/g, '').replace(',', '.'))
  for (const key of ['gross', 'tax', 'net']) {
    const year = await read(table.getByTestId('corridor-sale-' + key + '-year'))
    const month = await read(table.getByTestId('corridor-sale-' + key + '-month'))
    expect(Math.abs(year / 12 - month)).toBeLessThan(0.006)
    expect(Math.abs(year - (await read(page.getByTestId('sale-' + key))))).toBeLessThanOrEqual(0.5)
  }
}

async function clearOfBars(page: Page, el: Locator) {
  await expect(el).toBeInViewport({ ratio: 1 })
  const rect = (await el.boundingBox())!
  const dock = (await page.getByTestId('result-dock').boundingBox())!
  expect(rect.y).toBeGreaterThanOrEqual(dock.y + dock.height - 1)
  const mode = page.getByTestId('mode-edit')
  const bottom = (await mode.isVisible()) ? await mode.boundingBox() : null
  if (bottom) expect(rect.y + rect.height).toBeLessThanOrEqual(bottom.y + 1)
}

test('the first draw opens the retirement year after inspecting age 78 and matches its gross proceeds in both euro settings', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const { draw, pick, toggle, gross, net, currency, table } = proceeds(page)
  const initial = await readPersistedState(page)
  await page.getByTestId('fan-chart').getByRole('combobox').selectOption('78')
  await expect(draw).toContainText('6.229')
  await draw.tap()
  await expect(pick).toHaveValue('follow', { timeout: 15000 })
  const marker = page.getByTestId('corridor-plot')
  await expect(marker).toHaveAttribute('aria-valuenow', '60')
  await waitForScrollSettled(page)
  await clearOfBars(page, toggle)
  await expect(gross).toContainText('6.229')
  await expect(net).toContainText('5.934')
  await toggle.tap()
  await expect(table).toBeVisible()
  await assertAgainstLedger(page, table)
  const nominal = await table.innerText()
  await currency.getByRole('radio').last().tap()
  await expect(gross).toContainText('5.502')
  await expect(net).toContainText('5.242')
  await assertAgainstLedger(page, table)
  await expect(table).not.toHaveText(nominal)
  await expect(pick).toHaveValue('follow')
  await expect(marker).toHaveAttribute('aria-valuenow', '60')
  await expect(draw).toContainText('5.502')
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(initial)
  // Following the first year also follows a change of retirement date.
  await openPanel(page, 'person')
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(marker).toHaveAttribute('aria-valuenow', '61')
  await expect(table).toHaveAccessibleName(/61/)
  await expect(pick).toHaveValue('follow')
})

test('the monthly and yearly tax details follow the chosen age while the spending chart stays put', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const { card, toggle, table, gross, pick } = proceeds(page)
  const plot = card.getByTestId('corridor-plot')
  await expect(toggle).toBeVisible()
  await clearOfBars(page, toggle)
  expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect(gross).toContainText('€6,229')
  await toggle.press('Enter')
  await expect(table).toHaveAccessibleName(/60/)
  await expect(table.getByRole('columnheader')).toHaveCount(3)
  await expect(table.getByRole('rowheader')).toHaveCount(3)
  const top = (await plot.boundingBox())!.y
  const tax = table.getByTestId('corridor-sale-tax-year')
  const oldTax = await tax.innerText()
  await pick.selectOption('67')
  await expect(table).toHaveAccessibleName(/67/)
  await expect(tax).not.toHaveText(oldTax)
  await expect(gross).not.toContainText('€6,229')
  expect((await plot.boundingBox())!.y).toBeCloseTo(top, 0)
  await toggle.press('Escape')
  await expect(table).toBeHidden()
  await expect(toggle).toBeFocused()
  await expect(pick).toHaveValue('67')
  await expectNoHorizontalOverflow(page)
  await card.getByTestId('corridor-cashflow').tap()
  await expect(page.getByTestId('section-link-cashflow')).toHaveAttribute(
    'aria-current',
    'location'
  )
  await openSection(page, 'withdrawal')
  await expect(pick).toHaveValue('67')
})

test('the gross and net figures fit above the plot on a narrow phone and expose the underlying cents', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { card, toggle, table, gross, net } = proceeds(page)
  await expect(toggle).toBeVisible()
  await clearOfBars(page, toggle)
  await clearOfBars(page, card.locator('.ws-withdrawal-chart-frame'))
  const checkLines = () =>
    toggle.evaluate(
      (el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().height <= 46
    )
  expect(await checkLines()).toBe(true)
  await expect(gross).toContainText('6.229')
  await expect(net).toContainText('5.934')
  await toggle.tap()
  await expect(table).toBeVisible()
  await expect(table.getByTestId('corridor-sale-gross-month')).toContainText(/6\.22\d,\d\d/)
  await expect(table.getByTestId('corridor-sale-tax-month')).toContainText(/295,\d\d/)
  await expect(table.getByTestId('corridor-sale-net-month')).toContainText(/5\.93\d,\d\d/)
  await expectNoHorizontalOverflow(page)
  await expect
    .poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  // No word or currency symbol should be pushed onto a line of its own.
  const breaks = () =>
    table.evaluate((el) =>
      Array.from(el.querySelectorAll('td,th')).flatMap((cell) => {
        const range = document.createRange()
        range.selectNodeContents(cell)
        const tops = Array.from(range.getClientRects())
          .filter((rect) => rect.width > 1)
          .map((rect) => rect.top)
        return Math.max(...tops) - Math.min(...tops) > 2 ? [cell.textContent] : []
      })
    )
  expect(await breaks()).toEqual([])
  await card.getByRole('combobox').selectOption('90')
  await expect(table).toHaveAccessibleName(/90/)
  expect(await breaks()).toEqual([])
})

test('the expanded corridor keeps the whole graph in landscape and the same age in its proceeds', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const { card, sale, toggle, table, pick } = proceeds(page)
  const plot = card.getByTestId('corridor-plot')
  await card.getByTestId('corridor-expand').tap()
  await expect(plot).toBeInViewport({ ratio: 0.99 })
  await pick.first().selectOption('78')
  const chart = (await plot.boundingBox())!
  expect((await sale.boundingBox())!.y).toBeGreaterThan(chart.y + chart.height)
  await toggle.focus()
  await toggle.press('Enter')
  await expect(table).toBeVisible()
  await expect(table.locator('tbody tr').first()).toBeInViewport({ ratio: 0.99 })
  await expect(table).toHaveAccessibleName(/78/)
  await toggle.press('Escape')
  await expect(table).not.toBeVisible()
  await expect(page.getByTestId('expanded-chart')).toBeVisible()
  await expect(toggle).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('expanded-chart')).not.toBeVisible()
  await expect(pick.first()).toHaveValue('78')
  await expectNoHorizontalOverflow(page)
})
