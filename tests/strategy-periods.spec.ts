import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function compare(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#withdrawal`)
  const id = (name: string) => page.getByTestId(name)
  const table = id('strategy-compare-table')
  const picker = id('strategy-compare-age')
  const header = (name: string) => table.locator(`thead th[data-column="${name}"]`)
  const sort = (name: string) => id('strategy-sort-' + name)
  const current = table.locator('tbody tr[data-active]')
  const ready = async () => {
    await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
    await page.evaluate(() => document.fonts.ready)
  }
  await id('withdrawal-tab-compare').tap()
  await ready()
  return { id, table, picker, header, sort, current, ready }
}

test('spending at a chosen age and success through the end of the plan carry different headings', async ({
  page,
}) => {
  const { id, picker, header, sort, current } = await compare(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  const total = current.getByTestId('strategy-compare-lifetimeSpending')
  const success = current.getByTestId('strategy-compare-success').locator('strong')
  const amount = current.getByTestId('strategy-compare-monthly').locator('strong')
  const lifetime = await total.innerText()
  const rate = await success.innerText()
  await picker.selectOption('78')
  await expect(header('success')).toHaveAccessibleName('Erfolg bis 90')
  await expect(sort('success')).toHaveAccessibleName('Erfolg bis 90')
  await expect(header('lifetimeSpending')).toHaveAccessibleName('Gesamt 60–90')
  await expect(sort('monthly')).toHaveAccessibleName('Monatlich mit 78')
  await expect(amount).toContainText('5.188')
  await sort('monthly').tap()
  await expect(header('monthly')).toHaveAttribute('aria-sort', 'descending')
  await picker.selectOption('60')
  await expect(header('monthly')).toHaveAccessibleName('Monatlich mit 60')
  await expect(header('monthly')).toHaveAttribute('aria-sort', 'descending')
  await expect(sort('monthly')).toHaveAccessibleDescription(/Monatlich mit 60/)
  await expect(id('strategy-order').locator('option:checked')).toHaveText(/Monatlich mit 60/)
  await expect(header('success')).toHaveAccessibleName('Erfolg bis 90')
  await expect(amount).toContainText('5.242')
  await expect(success).toHaveText(rate)
  await expect(total).toHaveText(lifetime, { useInnerText: true })
  await id('strategy-compare-history').tap()
  await expect(header('success')).toHaveText('Erfolg bis 90')
  await expect(header('monthly')).toHaveText('Monatlich mit 60')
  await id('strategy-compare-history').tap()
  await picker.selectOption('average')
  await expect(header('monthly')).toHaveAccessibleName('Ausgaben pro Monat')
  await expect(header('success')).toHaveAccessibleName('Erfolgsquote')
  expect(await readPersistedState(page)).toEqual(before)
})

test('the same periods stay visible and sortable on a phone, including a different end age', async ({
  page,
}) => {
  const { id, picker, sort, header, ready, current } = await compare(page, 'en', 320, 740)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const snapshot = JSON.parse(localStorage.getItem(key)!)
    for (const params of [snapshot.state.params, snapshot.state.plans[0].params]) {
      params.retirementAge = 65
      params.endAge = 110
    }
    localStorage.setItem(key, JSON.stringify(snapshot))
  })
  await page.reload()
  await id('withdrawal-tab-compare').tap()
  await ready()
  await picker.selectOption('100')
  await sort('success').tap()
  await expect(sort('success')).toHaveAccessibleName('Success to age 110')
  await expect(header('success')).toHaveAttribute('aria-sort', 'descending')
  await expect(sort('monthly')).toHaveAccessibleName('Monthly at 100')
  const first = await header('success').boundingBox()
  expect(first?.height).toBeLessThan(49)
  await id('strategy-order').selectOption('lifetimeSpending:descending')
  await expect(current.getByTestId('strategy-compare-lifetimeSpending')).toContainText(
    'Total 65–110'
  )
  await expectNoHorizontalOverflow(page)
  await id('strategy-compare-budget').tap()
  await expect(header('success')).toHaveAccessibleName('Success rate')
  await expect(sort('success')).toHaveAccessibleName('Success')
  await expect(header('held')).toHaveAccessibleName('Budget met')
  await expectNoHorizontalOverflow(page)
})
