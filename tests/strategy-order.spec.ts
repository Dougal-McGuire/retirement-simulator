import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  holdRun,
  readPersistedState,
  test,
} from './helpers/workspace'

async function open(page: Page, locale = 'en') {
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  const rows = table.getByTestId('strategy-compare-row')
  const ready = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  const order = () =>
    rows.evaluateAll((items) => items.map((node) => node.getAttribute('data-strategy')))
  const column = (key: string) => table.locator('thead th[data-column="' + key + '"]')
  const sort = (key: string) => table.getByTestId('strategy-sort-' + key)
  const select = table.getByTestId('strategy-order')
  const amounts = async (key: string) => {
    const text = await rows
      .getByTestId('strategy-compare-' + key)
      .locator('strong')
      .allTextContents()
    expect(text).toHaveLength(5)
    return text.map((n) =>
      Number(
        key === 'monthly' ? n.replace(/[^0-9]/g, '') : n.replace(',', '.').replace(/[^0-9.]/g, '')
      )
    )
  }
  await ready()
  await expect(select).toBeVisible()
  return { table, rows, ready, order, column, sort, select, amounts }
}
const original = [
  'fixedReal',
  'vanguardDynamic',
  'guytonKlinger',
  'percentOfPortfolio',
  'lifecycleDynamic',
]
const highest = (values: number[]) => [...values].sort((a, b) => b - a)

test('column buttons put measured spending and rates in order, reverse, then reset without changing the plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 890 })
  const { order, column, sort, select, amounts, table } = await open(page, 'de')
  expect(await order()).toEqual(original)
  const baseline = await readPersistedState(page)
  const success = sort('success')
  const rates = await amounts('success')
  await success.focus()
  await success.press('Enter')
  await expect(column('success')).toHaveAttribute('aria-sort', 'descending')
  await expect(success).toBeFocused()
  expect(await amounts('success')).toEqual(highest(rates))
  await success.press('Space')
  expect(await amounts('success')).toEqual(highest(rates).reverse())
  await expect(column('success')).toHaveAttribute('aria-sort', 'ascending')
  await success.press('Enter')
  expect(await order()).toEqual(original)
  await expect(table.locator('[aria-sort]')).toHaveCount(0)
  for (const key of ['monthly', 'held']) {
    const values = await amounts(key)
    await sort(key).click()
    await expect(select).toHaveValue(key + ':descending')
    await expect(column(key)).toHaveAttribute('aria-sort', 'descending')
    expect(await amounts(key)).toEqual(highest(values))
    await expect(table.locator('[aria-sort]')).toHaveCount(1)
  }
  await select.selectOption('original')
  expect(await order()).toEqual(original)
  expect(await readPersistedState(page)).toEqual(baseline)
  await expectNoHorizontalOverflow(page)
})

test('the phone order picker includes budget coverage and reveals a sorted secondary column', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { table, select, amounts, order } = await open(page)
  await expect(select).toHaveAccessibleName('Sort strategies')
  const target = await select.boundingBox()
  expect(target!.height).toBeGreaterThanOrEqual(44)
  const held = await amounts('held')
  await select.selectOption('held:descending')
  expect(await amounts('held')).toEqual(highest(held))
  await expect(table.getByTestId('strategy-order-label')).toContainText('Budget')
  await select.selectOption('lifetimeSpending:descending')
  await expect(page.getByTestId('strategy-compare-details')).toHaveAttribute(
    'aria-expanded',
    'true'
  )
  await expect(table.getByTestId('strategy-compare-lifetimeSpending').first()).toBeVisible()
  await select.selectOption('original')
  expect(await order()).toEqual(original)
  expect((await readPersistedState(page))?.draft).toBeNull()
  await expectNoHorizontalOverflow(page)
})

test('reordering follows the chosen age while the trends stay in fixed positions during a drag', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { select, amounts, order, sort, column } = await open(page)
  const ages = page.getByTestId('strategy-compare-age')
  await sort('monthly').click()
  for (const age of ['60', '80', '89']) {
    await ages.selectOption(age)
    const monthly = await amounts('monthly')
    expect(monthly).toEqual(highest(monthly))
    await expect(column('monthly')).toHaveAttribute('aria-sort', 'descending')
  }
  const history = page.getByTestId('strategy-compare-history')
  await history.click()
  await expect(select).toHaveCount(0)
  const plotted = await order()
  await ages.selectOption('65')
  expect(await order()).toEqual(plotted)
  await history.click()
  await expect(select).toHaveValue('monthly:descending')
  await sort('volatility').click()
  await expect(column('volatility')).toHaveAttribute('aria-sort', 'ascending')
  await ages.selectOption('average')
  await expect(select).toHaveValue('original')
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('a sorted row opens and applies the intended rule and keeps the selected order through Undo', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, order, sort, ready, select } = await open(page)
  await sort('monthly').click()
  const ranked = await order()
  expect(ranked).not.toEqual(original)
  const openButton = table.getByTestId('strategy-inspect-fixedReal')
  await openButton.click()
  await expect(page.getByTestId('strategy-alternative')).toHaveValue('fixedReal')
  await page.keyboard.press('Escape')
  await expect(openButton).toBeFocused()
  await table.getByTestId('strategy-compare-apply-fixedReal').click()
  await expect(table.locator('tr[data-active]')).toHaveAttribute('data-strategy', 'fixedReal')
  await page.getByTestId('strategy-apply-undo').click()
  await ready()
  await expect(table.locator('tr[data-active]')).toHaveAttribute('data-strategy', 'vanguardDynamic')
  expect(await order()).toEqual(ranked)
  await expect(select).toHaveValue('monthly:descending')
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('a budget change keeps the selected order but only announces a ranking after the new measurements arrive', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, column, sort, select, amounts, order, ready } = await open(page)
  const budget = page.getByTestId('strategy-compare-budget')
  await sort('held').click()
  const initial = await order()
  await budget.click()
  await expect(column('held')).toHaveAttribute('aria-sort', 'descending')
  const target = page.getByTestId('strategy-budget-target')
  const next = await holdRun(page, 60)
  await target.fill('7000')
  await target.press('Enter')
  await next.held()
  await expect(table).toHaveAttribute('aria-busy', 'true')
  await expect(select).toHaveValue('held:descending')
  await expect(table.locator('[aria-sort]')).toHaveCount(0)
  await expect(table.getByTestId('strategy-compare-held').locator('strong')).toHaveCount(0)
  await next.release()
  await ready()
  await expect(column('held')).toHaveAttribute('aria-sort', 'descending')
  const measured = await amounts('held')
  expect(measured).toEqual(highest(measured))
  await page.getByTestId('strategy-budget-reset').click()
  await ready()
  await budget.click()
  expect(await order()).toEqual(initial)
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('the first header keeps its column name on a tablet and switches to the sort key on a phone', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, select, sort } = await open(page, 'de')
  await sort('held').click()
  const title = table.locator('thead th').first()
  await expect(title).toHaveAccessibleName('Strategie')
  await expect(title.getByText('Strategie', { exact: true })).toBeVisible()
  await expect(sort('held')).toHaveCSS(
    'color',
    await title.evaluate((el) => getComputedStyle(el).color)
  )
  const text = sort('held').locator('span')
  await expect(text).toHaveCSS('color', await title.evaluate((el) => getComputedStyle(el).color))
  for (const width of [1194, 767, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await expect(select).toHaveValue('held:descending')
    const metrics = await title.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const s = el.querySelector('select')!.getBoundingClientRect()
      return [el.scrollWidth - el.clientWidth, r.left - s.left, s.right - r.right, s.height]
    })
    expect(Math.max(...metrics.slice(0, 3))).toBeLessThanOrEqual(1)
    expect(metrics[3]).toBeGreaterThanOrEqual(44)
  }
  await expect(title.getByText('Budget', { exact: true })).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('age and budget headers keep the whole label and a visible sort direction at tablet and phone widths', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, column, sort } = await open(page, 'de')
  await page.getByTestId('strategy-compare-age').selectOption('80')
  const check = async (key: string) => {
    const text = sort(key).locator('span:visible').first()
    await expect(column(key)).toHaveAttribute('aria-sort', /ascending|descending/)
    const lines = await text.evaluate(
      (label) =>
        label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight)
    )
    expect(lines).toBeLessThanOrEqual(2.1)
    await expect(sort(key)).toHaveAccessibleName(/.+/)
  }
  for (const key of ['volatility', 'floor', 'monthly', 'lifetimeSpending', 'success']) {
    await sort(key).click()
    await check(key)
  }
  await page.getByTestId('strategy-compare-budget').click()
  for (const key of ['held', 'gap', 'duration', 'firstGap']) {
    await sort(key).click()
    await check(key)
  }
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(table.getByTestId('strategy-order-label')).toBeVisible()
  await sort('success').click()
  await expect(sort('success').getByText('Erfolg', { exact: true })).toBeVisible()
  await expect(sort('success')).toHaveAccessibleName('Erfolg')
  await expect(sort('success')).toHaveAccessibleDescription(/Erfolgsquote.*aufsteigend/)
  await expect(
    table.locator('thead th').first().getByText('Strategie', { exact: true })
  ).toBeVisible()
  await check('success')
  await expectNoHorizontalOverflow(page)
})
