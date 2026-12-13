import type { Page } from '@playwright/test'
import { expect, expectNoHorizontalOverflow, gotoWorkspace, test } from './helpers/workspace'

function explorer(page: Page) {
  const card = page.getByTestId('spending-corridor-chart')
  return {
    card,
    plot: card.getByTestId('corridor-plot'),
    pick: card.getByRole('combobox'),
    link: card.getByTestId('corridor-cashflow'),
    median: card.getByTestId('corridor-median'),
    rate: card.getByTestId('corridor-rate'),
    table: card.getByRole('table'),
    toggle: card.getByTestId('corridor-table-toggle'),
    options: card.getByTestId('corridor-options-trigger'),
  }
}

test('the first screen shows the spending plot and the chosen monthly amount on a narrow phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { card, plot, pick, link, median, toggle, options } = explorer(page)
  const frame = card.locator('.ws-withdrawal-chart-frame')
  await expect(frame).toBeInViewport({ ratio: 0.99 })
  await expect(plot).toHaveAttribute('aria-valuenow', '60')
  await expect(median).toContainText('€')
  await expect(median).toBeInViewport({ ratio: 1 })
  const bottom = await page.getByTestId('mode-edit').boundingBox()
  expect(await frame.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(
    bottom!.y
  )
  for (const target of [
    pick,
    link,
    card.getByTestId('previous-year'),
    card.getByTestId('next-year'),
    toggle,
    options,
  ]) {
    const rect = (await target.boundingBox())!
    expect(Math.min(rect.height, rect.width)).toBeGreaterThanOrEqual(44)
  }
  await expectNoHorizontalOverflow(page)
})

test('the chosen year survives changing euro units and travels to cash flow, assets and back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { plot, pick, card, link, median, rate } = explorer(page)
  await expect(plot).toBeInViewport({ ratio: 0.99 })
  await plot.press('PageUp')
  await plot.press('ArrowRight')
  await card.getByTestId('next-year').click()
  await expect(pick).toHaveValue('67')
  await expect(link).toHaveAccessibleName(/67/)
  await expect(plot).toHaveAttribute('aria-valuetext', /67.*€.*%/)
  const before = await median.innerText()
  const fraction = await rate.innerText()
  await page.getByTestId('display-toggle').getByRole('radio').nth(1).click()
  await expect(median).not.toHaveText(before)
  await expect(rate).toHaveText(fraction)
  await expect(pick).toHaveValue('67')
  await link.click()
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('67')
  await page.getByTestId('cashflow-year-select').selectOption('68')
  await page.getByTestId('section-link-result').click()
  await expect(page.getByTestId('fan-chart').getByRole('slider')).toHaveAttribute(
    'aria-valuenow',
    '68'
  )
  await page.getByTestId('section-link-withdrawal').click()
  await expect(pick).toHaveValue('68')
  await plot.press('End')
  await expect(link).toHaveAccessibleName(/90/)
  await plot.press('Home')
  await expect(link).toHaveAccessibleName(/60/)
  await expect(page.getByTestId('bar-dirty')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('touching a pension label and scrubbing both commit the year without a tooltip covering the plot', async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await gotoWorkspace(page, '/en/simulation#withdrawal')
    const { card, plot, pick, link } = explorer(page)
    await card
      .getByTestId('corridor-marker-label')
      .filter({ hasText: /pension/i })
      .tap()
    await expect(pick).toHaveValue('67')
    await expect(card.getByRole('tooltip')).toHaveCount(0)
    await expect(link).toHaveAccessibleName(/67/)
    await plot.tap({ position: { x: (await plot.boundingBox())!.width / 2, y: 65 } })
    await expect(pick).toHaveValue('75')
    const rect = (await plot.boundingBox())!
    await page.mouse.move(rect.x + rect.width / 2, rect.y + 64)
    await page.mouse.down()
    await page.mouse.move(rect.x + rect.width * 0.9, rect.y + 64, { steps: 4 })
    await page.mouse.up()
    await expect(pick).toHaveValue('87')
    await expectNoHorizontalOverflow(page)
  } finally {
    await page.close()
  }
})

test('the annual table opens on the selected row and agrees with all eight readouts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const { card, pick, table, toggle, plot, link } = explorer(page)
  await pick.selectOption('88')
  const columns = ['low', 'median', 'high', 'floor', 'ceiling', 'income', 'portfolio', 'rate']
  const values = await Promise.all(
    columns.map((key) => card.getByTestId('corridor-' + key).innerText())
  )
  await toggle.click()
  await expect(plot).toBeHidden()
  const selected = table.locator('tbody tr[aria-current="true"]')
  await expect(selected.getByRole('button')).toHaveText('88')
  await expect(selected.getByRole('button')).toBeInViewport({ ratio: 0.99 })
  await expect(selected.getByRole('cell')).toHaveText(values.slice(0, 3))
  await page.setViewportSize({ width: 1194, height: 834 })
  await expect(selected.getByRole('cell')).toHaveText(values)
  await table.getByRole('button', { name: /86/ }).click()
  await expect(link).toHaveAccessibleName(/86/)
  await toggle.click()
  await expect(plot).toHaveAttribute('aria-valuenow', '86')
  await expectNoHorizontalOverflow(page)
})

test('changing the scale and the age window keeps the year consistent and a ledger choice outside zoom wins', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { card, plot, pick, options, link } = explorer(page)
  await options.click()
  const menu = page.getByTestId('corridor-options')
  await expect(menu.getByRole('slider')).toHaveCount(2)
  await expect(card.getByTestId('corridor-clipped')).toBeVisible()
  await menu.getByRole('button', { name: 'Gesamtbereich' }).click()
  await expect(card.getByTestId('corridor-clipped')).toHaveCount(0)
  await menu.getByRole('slider').first().press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(options).toBeFocused()
  await expect(plot).toHaveAttribute('aria-valuemin', '61')
  await expect(pick).toHaveValue('61')
  await expect(card.getByTestId('corridor-range-reset')).toBeVisible()
  await link.click()
  await page.getByTestId('cashflow-year-select').selectOption('60')
  await page.getByTestId('section-link-withdrawal').click()
  await expect(plot).toHaveAttribute('aria-valuemin', '60')
  await expect(plot).toHaveAttribute('aria-valuenow', '60')
  await expect(card.getByTestId('corridor-range-reset')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('small screens keep every table group in reach without sliding across cut off amounts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { card, pick, table, toggle, options } = explorer(page)
  const bounds = await Promise.all([toggle, options].map((link) => link.boundingBox()))
  expect(bounds[0]!.x + bounds[0]!.width).toBeLessThanOrEqual(bounds[1]!.x)
  await pick.selectOption('88')
  await toggle.click()
  for (const [group, keys] of [
    ['Ausgaben', ['low', 'median', 'high']],
    ['Grenzen', ['median', 'floor', 'ceiling']],
    ['Finanzierung', ['income', 'portfolio', 'rate']],
  ] as const) {
    const button = card.getByRole('button', { name: group, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    const cells = table.locator('tbody tr[aria-current="true"]').getByRole('cell')
    const amounts = await Promise.all(
      keys.map((key) => card.getByTestId('corridor-' + key).innerText())
    )
    await expect(cells).toHaveText(amounts)
    const region = card.getByTestId('corridor-table')
    expect(await region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await expect(cells.last()).toBeInViewport({ ratio: 0.99 })
  }
  await expectNoHorizontalOverflow(page)
})

test('the rule summary and the plotted year stay visible together when editing on a tablet', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { plot, card, toggle } = explorer(page)
  const values = page.getByTestId('withdrawal-planner-stats')
  await expect(plot).toBeInViewport({ ratio: 0.99 })
  await expect(values).toBeInViewport({ ratio: 0.99 })
  await toggle.click()
  const region = card.getByTestId('corridor-table')
  expect(await region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await expect(card.getByRole('columnheader')).toHaveCount(9)
  await expectNoHorizontalOverflow(page)
})

test('chart options open fully between the two bars on a landscape phone', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  for (const name of ['corridor', 'fan']) {
    if (name === 'fan') await page.getByTestId('section-link-result').click()
    const trigger = page.getByTestId(name + '-options-trigger')
    await trigger.click()
    const options = page.getByTestId(name + '-options')
    await expect(options).toBeInViewport({ ratio: 0.99 })
    await expect
      .poll(async () =>
        options.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          const mode = document.querySelector('[data-testid="mode-bar"]')!.getBoundingClientRect()
          return rect.bottom <= mode.top && rect.height >= 44
        })
      )
      .toBe(true)
    await expect(trigger).toBeInViewport({ ratio: 0.99 })
    // The box can fit while a slider is still clipped inside it.
    for (const control of await options.locator('input, button').all()) {
      await expect(control).toBeInViewport({ ratio: 0.99 })
    }
    await options.getByRole('slider').first().press('ArrowRight')
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await expectNoHorizontalOverflow(page)
  }
})

test('retirement and pension labels stay apart inside a short zoom on the smallest phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { card, options, plot } = explorer(page)
  await options.click()
  const end = page.getByTestId('corridor-options').getByRole('slider').last()
  for (let i = 0; i < 16; i++) await end.press('ArrowLeft')
  await page.keyboard.press('Escape')
  await expect(plot).toHaveAttribute('aria-valuemax', '74')
  const markers = card.getByTestId('corridor-marker-label')
  await expect(markers).toHaveCount(2)
  const overlap = await markers.evaluateAll((elements) => {
    const [a, b] = elements.map((el) => el.getBoundingClientRect())
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  })
  expect(overlap).toBe(false)
  await expectNoHorizontalOverflow(page)
})

test('opening the spending table on a short screen reveals the selected age above navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const { card, pick, toggle, table } = explorer(page)
  await pick.selectOption('87')
  await toggle.click()
  const row = table.locator('tbody tr[aria-current="true"]')
  await expect(row.getByRole('button')).toHaveText('87')
  await expect
    .poll(async () =>
      row.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const bar = document.querySelector('[data-testid="mode-bar"]')!.getBoundingClientRect()
        return (
          rect.bottom <= bar.top &&
          el.contains(document.elementFromPoint(rect.left + 10, rect.top + rect.height / 2))
        )
      })
    )
    .toBe(true)
  await card.getByRole('button', { name: 'Funding', exact: true }).click()
  await expect(row.getByRole('cell')).toHaveCount(3)
  await row.getByRole('button').press('ArrowDown')
  await expect(pick).toHaveValue('88')
  await expect(row.getByRole('button')).toBeFocused()
  await expectNoHorizontalOverflow(page)
})
