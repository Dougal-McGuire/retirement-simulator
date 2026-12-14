import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function overview(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation`)
  const id = (key: string) => page.getByTestId(key)
  const d = id('shortfall-details')
  await d.locator('summary').first().tap()
  const mode = id('gap-view')
  await expect(mode).toBeVisible()
  const chart = id('gap-chart')
  const pick = id('gap-age')
  const count = id('gap-year-count')
  const amount = id('gap-year-month')
  return {
    id,
    d,
    mode,
    chart,
    pick,
    count,
    amount,
    first: mode.getByRole('radio').first(),
    year: mode.getByRole('radio').last(),
  }
}

test('the first year and affected years have independent scales at the same age', async ({
  page,
}) => {
  const { id, d, first, year, pick, count, amount, chart } = await overview(page, 'de', 1194, 834)
  const saved = await readPersistedState(page)
  const scale = d.locator('.ws-gaps-scale span').first()
  const plot = () =>
    chart
      .locator('.ws-gaps-bar')
      .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().height))
  await pick.selectOption('68')
  await expect(id('gap-new-count')).toHaveText('1')
  await expect(id('gap-cumulative')).toHaveText('2 von 500')
  await expect(scale).toHaveText('7')
  const before = await plot()
  await first.press('ArrowRight')
  await expect(year).toBeChecked()
  await expect(year).toBeFocused()
  await expect(pick).toHaveValue('68')
  await expect(count).toHaveText('2 von 500')
  await expect(amount).toHaveText(/1\.661,03\s€/)
  await expect(chart).toHaveAttribute('aria-valuetext', /68.*2 von 500.*1\.661,03/)
  await expect(scale).toHaveText('45')
  const after = await plot()
  expect(after[68 - 55]).toBeLessThan(before[68 - 55])
  expect(after.at(-1)).toBeCloseTo(before.at(-1)!, 0)
  await chart.press('Home')
  await expect(count).toHaveText('0 von 500')
  await expect(amount).toHaveText('—')
  await id('gap-first').tap()
  await expect(pick).toHaveValue('66')
  await expect(amount).toHaveText(/374,93\s€/)
  await id('gap-peak').tap()
  await expect(pick).toHaveValue('90')
  await expect(count).toHaveText('45 von 500')
  await year.press('ArrowLeft')
  await expect(first).toBeChecked()
  await expect(id('gap-new-count')).toHaveText('7')
  await expect(id('gap-cumulative')).toHaveText('45 von 500')
  expect(await readPersistedState(page)).toEqual(saved)
})

test('the monthly gap in today’s euros matches Cash flow at the selected age on a phone', async ({
  page,
}) => {
  const { id, first, year, pick, count, amount, chart } = await overview(page, 'en', 320, 740)
  for (const button of [first, year]) {
    const b = (await button.boundingBox())!
    expect(Math.min(b.height, b.width)).toBeGreaterThanOrEqual(44)
  }
  await year.tap()
  await pick.selectOption('68')
  await id('display-toggle').getByRole('radio').last().tap()
  await expect(amount).toHaveText(/€1,178\.69/)
  await expect(count).toHaveText('2 of 500')
  await chart.press('ArrowRight')
  await expect(count).toHaveText('3 of 500')
  const gap = await amount.innerText()
  await expectNoHorizontalOverflow(page)
  await id('gap-to-cashflow').tap()
  await expect(id('cashflow-year-select')).toHaveValue('69')
  await expect(id('cashflow-gap-month')).toHaveText(gap)
  await expect(id('cashflow-gap-count')).toContainText('3 of 500')
})

test('changing the count on a short screen keeps the year, amount, plot and selected label clear of both bars', async ({
  page,
}) => {
  const { id, d, first, year, pick, count, amount, chart } = await overview(page, 'de', 568, 320)
  await pick.selectOption('68')
  const visible = async () => {
    await expect
      .poll(() =>
        d.evaluate((el) => {
          const style = getComputedStyle(document.documentElement)
          const top = parseFloat(style.getPropertyValue('--ws-scroll-pad-top'))
          const bottom = innerHeight - parseFloat(style.getPropertyValue('--ws-scroll-pad-bottom'))
          const items = [
            '[data-testid=gap-view]',
            '[data-testid=gap-age]',
            '.ws-gaps-toolbar dl',
            '[data-testid=gap-to-cashflow]',
            '.ws-gaps-bars',
            '.ws-gaps-bars [data-current] .cf-axis-label',
          ]
          return items.filter((selector) => {
            const n = el.querySelector(selector)
            if (!n) return true
            const box = n.getBoundingClientRect()
            return box.top < top - 0.5 || box.bottom > bottom + 0.5
          })
        })
      )
      .toEqual([])
  }
  // The mode switch is the last control fully in view, as when reading
  // the page down from the summary in a landscape browser.
  await year.evaluate((el) => {
    const style = getComputedStyle(document.documentElement)
    const bottom = innerHeight - parseFloat(style.getPropertyValue('--ws-scroll-pad-bottom'))
    scrollBy({ top: el.getBoundingClientRect().bottom + 2 - bottom, behavior: 'instant' })
  })
  await first.press('ArrowRight')
  await expect(year).toBeFocused()
  await expect(amount).toHaveText(/1\.661,03\s€/)
  await expect(count).toHaveText('2 von 500')
  await visible()
  await first.tap()
  await expect(id('gap-new-count')).toHaveText('1')
  await visible()
  await chart.press('Home')
  await expect(pick).toHaveValue('55')
  await visible()
})
