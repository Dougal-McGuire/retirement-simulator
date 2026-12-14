import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  test,
} from './helpers/workspace'
async function translate(page: Page, lang: 'en' | 'de') {
  await page.getByTestId('dashboard-tools').click()
  const name = lang === 'en' ? 'English' : 'Deutsch'
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  await expect(page).toHaveURL(new RegExp('/' + lang + '/simulation#compare$'))
  await expect(page.locator('html')).toHaveAttribute('lang', lang)
}
async function comparison(page: Page) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await page.getByTestId('editor-retirementAge-increase').click()
  const before = await readPersistedState(page)
  const view = await enterCompare(page)
  const heads = view.getByTestId('compare-plan-result')
  const ready = async (count = 2) => {
    await expect(heads).toHaveCount(count, { timeout: 60000 })
  }
  await ready()
  const chart = view.getByTestId('compare-fan-chart')
  const age = chart.locator('.ws-year-picker select')
  const toggle = chart.getByTestId('fan-table-toggle')
  const table = chart.getByTestId('compare-year-table')
  const filter = view.getByTestId('compare-filter')
  const full = view.getByTestId('compare-final')
  const delta = chart.getByTestId('compare-asset-mode').getByRole('radio').last()
  return { view, chart, age, toggle, table, filter, full, delta, ready, before }
}

test('translation keeps the full run, window, signed table and filter, leaving comparison releases those choices', async ({
  page,
}) => {
  test.slow()
  const { view, chart, age, table, toggle, filter, full, delta, ready, before } =
    await comparison(page)
  await full.click()
  await ready()
  await chart.getByTestId('fan-options-trigger').click()
  await chart
    .getByTestId('fan-options')
    .getByRole('button', { name: 'Retired', exact: true })
    .click()
  await page.keyboard.press('Escape')
  await age.selectOption('78')
  await delta.click()
  await toggle.click()
  await filter.click()
  const read = async () =>
    table
      .locator('tr[aria-current="true"] td')
      .last()
      .evaluate((el) => el.textContent?.replace(/[^\d+−±]/g, ''))
  const amount = await read()
  expect(amount?.length).toBeGreaterThan(1)
  for (const lang of ['de', 'en'] as const) {
    await page.setViewportSize(
      lang === 'de' ? { width: 390, height: 844 } : { width: 1194, height: 834 }
    )
    await translate(page, lang)
    await ready()
    await expect(full).toHaveAttribute('aria-pressed', 'true')
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await expect(age).toHaveValue('78')
    await expect(delta).toHaveAttribute('aria-checked', 'true')
    await expect(chart.getByTestId('fan-range-reset')).toHaveText(/61–90/)
    await expect(table).toBeVisible()
    await expect(table.locator('tr[aria-current="true"] button')).toHaveText('78')
    expect(await read()).toBe(amount)
    await expectNoHorizontalOverflow(page)
  }
  expect(await readPersistedState(page)).toEqual(before)
  await view.getByTestId('compare-exit').click()
  await expect(view).toHaveCount(0)
  await enterCompare(page)
  await ready()
  await expect(full).toHaveAttribute('aria-pressed', 'false')
  await expect(filter).toHaveAttribute('aria-pressed', 'false')
  await expect(delta).toHaveAttribute('aria-checked', 'false')
  await expect(table).toBeHidden()
  await expect(age).toHaveValue('follow')
  await expect(chart.getByTestId('fan-range-reset')).toHaveCount(0)
})

test('turning off a comparison plan survives the language switch along with the chart scale', async ({
  page,
}) => {
  const { view, chart, age, ready, before } = await comparison(page)
  await age.selectOption('73')
  await chart.getByTestId('fan-options-trigger').click()
  await chart.getByTestId('fan-options').locator('.ws-fan-scale button').last().click()
  await page.keyboard.press('Escape')
  await view.locator('.compare-chip[aria-pressed=true]').last().click()
  await ready(0)
  await translate(page, 'de')
  await expect(age).toHaveValue('73')
  await expect(view.locator('.compare-chip[aria-pressed=true]')).toHaveCount(1)
  await expect(view.getByTestId('compare-spending')).toHaveCount(0)
  await chart.getByTestId('fan-options-trigger').click()
  await expect(
    chart.getByTestId('fan-options').locator('.ws-fan-scale button').last()
  ).toHaveAttribute('aria-pressed', 'true')
  expect(await readPersistedState(page)).toEqual(before)
})

test('changing languages takes me back to the spending section, then to assumptions, without an extra Back step', async ({
  page,
}) => {
  test.slow()
  const { view, age, ready, filter } = await comparison(page)
  await page.setViewportSize({ width: 390, height: 780 })
  await age.selectOption('78')
  const readSection = async (index: number, name: string, lang: 'de' | 'en') => {
    const title = view.locator('#compare-' + name + '-title')
    await view.getByTestId('compare-jump').click()
    await view.getByTestId('compare-jump-menu').getByRole('menuitem').nth(index).click()
    await expect(title).toBeFocused()
    await translate(page, lang)
    await ready()
    await expect(title).toBeFocused()
    await expect
      .poll(() =>
        title.evaluate((el) => {
          const h = document.querySelector('.compare-header')!.getBoundingClientRect()
          const r = el.getBoundingClientRect()
          return (
            r.top >= h.bottom - 1 &&
            el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          )
        })
      )
      .toBe(true)
    await expect(age).toHaveValue('78')
  }
  // With the inputs collapsed, spending and assumptions can have the
  // same scroll offset. Use the heading the reader actually chose.
  await filter.click()
  await readSection(2, 'spending', 'de')
  await readSection(3, 'inputs', 'en')
  // A subsequent scroll takes priority over that choice.
  const assets = view.locator('#compare-assets-title')
  await assets.evaluate((el) =>
    el.closest('.compare-body > *')!.scrollIntoView({ block: 'start', behavior: 'instant' })
  )
  await translate(page, 'de')
  await ready()
  await expect(assets).toBeFocused()
  await expect(age).toHaveValue('78')
  await translate(page, 'en')
  await ready()
  await expect(assets).toBeFocused()
  await page.goBack()
  await expect(view).toHaveCount(0)
})
