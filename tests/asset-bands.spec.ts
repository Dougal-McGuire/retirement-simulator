import type { Locator, Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  showCanvas,
  test,
} from './helpers/workspace'

test.use({ hasTouch: true })

function assets(page: Page) {
  const chart = page.getByTestId('fan-chart')
  return {
    chart,
    inner: chart.getByTestId('fan-band-inner'),
    outer: chart.getByTestId('fan-band-outer'),
    marker: chart.getByTestId('fan-band-marker'),
    amount: chart.getByTestId('year-median'),
    reading: chart.getByTestId('year-range'),
    plot: chart.getByRole('slider').first(),
    toggle: chart.getByTestId('fan-table-toggle'),
    table: chart.getByTestId('fan-table'),
  }
}

async function endpoints(page: Page, age: number, band: 'inner' | 'outer') {
  const { table, plot } = assets(page)
  const row = table.locator('tbody tr').filter({ hasText: new RegExp('^' + age) })
  const values = await row.locator('td[data-values="' + band + '"]').allTextContents()
  expect(values).toHaveLength(2)
  await expect(plot).toHaveAttribute('aria-valuenow', String(age))
  const spoken = (await plot.getAttribute('aria-valuetext'))!.replace(/\s+/g, ' ')
  for (const amount of values) expect(spoken).toContain(amount.trim().replace(/\s+/g, ' '))
}

test('the selected band follows an age and euro change without moving the median or editing the plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const { inner, outer, marker, amount, reading, plot } = assets(page)
  await expect(inner).toBeVisible()
  await expect(outer).toHaveAttribute('aria-pressed', 'true')
  await plot.press('End')
  await endpoints(page, 90, 'outer')
  const before = await amount.innerText()
  const edge = (await marker.boundingBox())!.height
  const label = await reading.innerText()
  await inner.tap()
  await expect(inner).toHaveAttribute('aria-pressed', 'true')
  await expect(outer).toHaveAttribute('aria-pressed', 'false')
  await expect(amount).toHaveText(before)
  await expect(reading).toContainText('6 von 10')
  await expect(reading).not.toHaveText(label)
  expect((await marker.boundingBox())!.height).toBeLessThan(edge)
  await endpoints(page, 90, 'inner')
  await plot.press('ArrowLeft')
  await endpoints(page, 89, 'inner')
  await page.getByTestId('display-toggle').getByRole('radio').nth(1).click()
  await endpoints(page, 89, 'inner')
  await outer.press('Space')
  await expect(reading).toContainText('8 von 10')
  await endpoints(page, 89, 'outer')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
})

test('the chart and compact table share a range and retain it across the saved-plan columns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await showCanvas(page)
  const { chart, table, inner, outer, plot, toggle, reading } = assets(page)
  await expect(chart.getByTestId('fan-legend-saved')).toBeVisible()
  await chart.getByRole('combobox').selectOption('72')
  await expect(inner).toBeVisible()
  await inner.tap()
  await expect(plot).toHaveAttribute('aria-valuetext', /6 in 10/)
  await toggle.tap()
  await expect(table.getByRole('columnheader', { name: 'P20' })).toBeVisible()
  await expect(table.locator('tr[aria-current="true"]')).toContainText('72')
  await chart.getByRole('button', { name: 'saved', exact: true }).click()
  await expect(table.locator('th[data-values="saved"]')).toBeVisible()
  await toggle.tap()
  await expect(inner).toHaveAttribute('aria-pressed', 'true')
  await expect(reading).toContainText('6 in 10')
  await endpoints(page, 72, 'inner')
  await toggle.tap()
  await chart.getByRole('button', { name: 'P10–P90' }).click()
  await toggle.tap()
  await expect(outer).toHaveAttribute('aria-pressed', 'true')
  await endpoints(page, 72, 'outer')
})

async function sameLine(el: Locator, pattern: RegExp) {
  return el.evaluate((container, source) => {
    const texts = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
    let top = Infinity
    let bottom = -Infinity
    let matched = false
    const text = new RegExp(source)
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const match = node.textContent?.match(text)
      if (!match) continue
      matched = true
      const range = document.createRange()
      range.setStart(node, match.index!)
      range.setEnd(node, match.index! + match[0].length)
      for (const rect of range.getClientRects()) {
        top = Math.min(top, rect.top)
        bottom = Math.max(bottom, rect.bottom)
      }
    }
    return matched && top < bottom && bottom - top < 22
  }, pattern.source)
}

test('the count and the return range each stay on one line in a narrow summary', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const head = page.locator('#result')
  await expect(head.getByTestId('return-range').locator('strong')).toContainText('%')
  for (const width of [1194, 320, 390, 834, 1180, 1366]) {
    await page.setViewportSize({ width, height: 834 })
    for (const [id, text] of [
      ['simulation-precision', /von.*Verläufen/],
      ['return-range', /–.*%/],
    ] as const) {
      await expect
        .poll(() => sameLine(head.getByTestId(id), text), {
          message: 'complete ' + id + ' at ' + width,
        })
        .toBe(true)
    }
    await expectNoHorizontalOverflow(page)
  }
})

test('both shaded ranges stay reachable on the smallest phone before and after the first edit', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/de/simulation')
  const { chart, inner, outer, plot } = assets(page)
  await expect(inner).toBeVisible()
  const top = () =>
    plot.evaluate(
      (p) =>
        p.getBoundingClientRect().top -
        p.closest('[data-testid="fan-chart"]')!.getBoundingClientRect().top
    )
  const y = await top()
  for (const dirty of [false, true]) {
    if (dirty) {
      await nudgeLever(page)
      await showCanvas(page)
      await expect(chart.getByTestId('fan-legend-saved')).toBeVisible()
    }
    for (const control of [inner, outer]) {
      await control.tap()
      await expect(control).toHaveAttribute('aria-pressed', 'true')
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(Math.abs((await top()) - y)).toBeLessThan(2)
    }
    await expectNoHorizontalOverflow(page)
  }
  await chart.getByTestId('fan-expand').tap()
  await page.setViewportSize({ width: 568, height: 320 })
  await inner.tap()
  await expect(plot).toBeInViewport({ ratio: 0.99 })
  await expect(chart.getByTestId('year-cashflow')).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press('Escape')
  await expect(inner).toHaveAttribute('aria-pressed', 'true')
})

test('zooming with a saved line keeps the plot level and all header controls inside its frame', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1255, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await nudgeLever(page)
  const { chart, plot, inner } = assets(page)
  await expect(chart.getByTestId('fan-legend-saved')).toBeVisible()
  await inner.click()
  const height = () =>
    plot.evaluate(
      (el) => el.getBoundingClientRect().top - el.parentElement!.getBoundingClientRect().top
    )
  const y = await height()
  const options = chart.getByTestId('fan-options-trigger')
  await options.click()
  await chart.getByTestId('fan-options').getByRole('slider').first().press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(chart.getByTestId('fan-range-reset')).toBeVisible()
  for (const width of [1255, 753, 760]) {
    await page.setViewportSize({ width, height: 834 })
    await expect.poll(async () => Math.abs((await height()) - y)).toBeLessThan(2)
    expect(
      await chart.locator('.ws-fan-head').evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBeLessThanOrEqual(1)
    await expectNoHorizontalOverflow(page)
  }
})

test('the long follow option stays inside the year picker with both step buttons free', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  const { chart, plot } = assets(page)
  const picker = chart.getByRole('combobox')
  const controls = chart.locator('.ws-year-stepper')
  await expect(picker).toHaveValue('follow')
  await controls.scrollIntoViewIfNeeded()
  const extra = () => controls.evaluate((row) => row.scrollWidth - row.clientWidth)
  expect.soft(await extra()).toBeLessThanOrEqual(1)
  await chart.getByTestId('next-year').tap()
  await expect(picker).toHaveValue('61')
  await picker.selectOption('67')
  await expect(plot).toHaveAttribute('aria-valuenow', '67')
  await chart.getByTestId('previous-year').tap()
  await expect(picker).toHaveValue('66')
  await picker.selectOption('follow')
  await expect(plot).toHaveAttribute('aria-valuenow', '60')
  expect(await extra()).toBeLessThanOrEqual(1)
})
