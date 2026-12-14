import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openSection,
  readPersistedState,
} from './helpers/workspace'

async function dateOf(page: Page, selector: Locator, age: number, origin = 55) {
  const year = String((await page.evaluate(() => new Date().getFullYear())) + age - origin)
  await expect(selector).toHaveValue(String(age))
  await expect(selector.locator('option:checked')).toContainText(year)
  const entry = selector.locator('..')
  await expect(entry.locator('.ws-calendar-year')).toHaveText(year)
  const fit = await entry.evaluate((el) => {
    const year = el.querySelector('small')!.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    const select = el.querySelector('select')!.getBoundingClientRect()
    return (
      select.height >= 44 &&
      select.width >= 44 &&
      el.scrollWidth <= el.clientWidth + 1 &&
      year.left >= b.left - 1 &&
      year.right <= b.right + 1 &&
      year.top >= b.top &&
      year.bottom <= b.bottom + 1
    )
  })
  expect(fit).toBe(true)
  await expectNoHorizontalOverflow(page)
}
test('the five rules show one calendar year in both tables and leave the retirement average undated', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const before = await readPersistedState(page)
  const id = (key: string) => page.getByTestId(key)
  await openSection(page, 'withdrawal')
  await id('withdrawal-tab-compare').click()
  const age = id('strategy-compare-age')
  await expect(id('strategy-compare-table')).toHaveAttribute('aria-busy', 'false', {
    timeout: 45000,
  })
  await expect(age).toHaveValue('average')
  await expect(age.locator('..').locator('.ws-calendar-year')).toHaveCount(0)
  const box = await age.boundingBox()
  await age.selectOption('78')
  await dateOf(page, age, 78)
  expect((await age.boundingBox())!.width).toBe(box!.width)
  await id('strategy-monthly-fixedReal').click()
  const point = id('strategy-age')
  await dateOf(page, point, 78)
  await id('strategy-difference-plot').press('End')
  await dateOf(page, point, 90)
  await page.keyboard.press('Escape')
  await dateOf(page, age, 90)
  await id('strategy-compare-budget').click()
  await id('strategy-breakdown-vanguardDynamic').click()
  await id('breakdown-views').getByRole('radio').last().click()
  const breakdown = id('breakdown-age')
  await dateOf(page, breakdown, 90)
  await breakdown.selectOption('61')
  await dateOf(page, breakdown, 61)
  await page.keyboard.press('Escape')
  await id('strategy-compare-budget').click()
  await age.selectOption('average')
  await expect(age.locator('..').locator('.ws-calendar-year')).toHaveCount(0)
  expect(await readPersistedState(page)).toEqual(before)
})
test('coverage and funding use the plan calendar even when the displayed years start later', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const id = (key: string) => page.getByTestId(key)
  const saved = await readPersistedState(page)
  await id('coverage-head').click()
  const life = id('coverage-age')
  await dateOf(page, life, 90)
  await life.selectOption('55')
  await dateOf(page, life, 55)
  await page.keyboard.press('Escape')
  await id('shortfall-details').locator('summary').first().click()
  const gaps = id('gap-age')
  await gaps.selectOption('68')
  await dateOf(page, gaps, 68)
  await id('gap-view').getByRole('radio').last().click()
  await id('gap-chart').press('End')
  await dateOf(page, gaps, 90)
  expect(await readPersistedState(page)).toEqual(saved)
})
