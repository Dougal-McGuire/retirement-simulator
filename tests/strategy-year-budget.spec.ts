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
  const inspector = id('strategy-inspector')
  const currency = id('display-toggle')
  const age = id('strategy-compare-age')
  const amount = id('strategy-monthly-fixedReal')
  const money = inspector.getByTestId('strategy-money')
  const open = async (year?: string) => {
    await id('withdrawal-tab-compare').tap()
    await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
    if (year) await age.selectOption(year)
    await amount.tap()
    await expect(inspector).toBeVisible()
    await expect(money).toBeVisible()
  }
  return { id, open, inspector, currency, age, amount, money }
}

test('the chosen year explains how the budget held then, separately from every retirement year', async ({
  page,
}) => {
  test.slow()
  const { id, open, inspector } = await compare(page, 'de', 1194, 834)
  await open('78')
  const age = id('strategy-age')
  const before = await readPersistedState(page)
  const base = id('strategy-base-year')
  const preview = id('strategy-preview-year')
  const row = inspector.getByRole('row', { name: /Budget mit 78/ })
  await expect(row).toBeVisible()
  await expect(inspector.getByRole('columnheader', { name: 'Kennzahl' })).toBeVisible()
  await expect(inspector.getByRole('rowheader', { name: 'Erfolg bis 90' })).toBeVisible()
  await expect(base).toHaveText('49 %')
  await expect(preview).toHaveText('88,6 %')
  await expect(row).toContainText('245 von 500')
  await expect(row).toContainText('443 von 500')
  await expect(row).toContainText('+39,6 Pkt.')
  await expect(id('strategy-base-held')).toHaveText('3,8 %')
  await expect(id('strategy-preview-held')).toHaveText('59,4 %')
  await id('strategy-measure-p10').tap()
  await expect(preview).toHaveText('88,6 %')
  await id('strategy-alternative').selectOption('guytonKlinger')
  await expect(preview).toHaveText('50,6 %')
  await age.selectOption('61')
  await expect(base).toHaveText('7,6 %')
  await expect(preview).toHaveText('18,6 %')
  await expect(id('strategy-base-held')).toHaveText('3,8 %')
  await age.selectOption('60')
  await expect(base).toHaveText('100 %')
  await expect(preview).toHaveText('100 %')
  await age.selectOption('average')
  await expect(base).toHaveCount(0)
  await expect(id('strategy-base-held')).toHaveText('3,8 %')
  await page.keyboard.press('Escape')
  expect(await readPersistedState(page)).toEqual(before)
})

test('chart taps and keyboard updates track the current age and keep the two time periods clear on phones', async ({
  page,
}) => {
  test.slow()
  const { id, inspector, age } = await compare(page, 'en', 320, 740)
  await id('withdrawal-tab-compare').tap()
  await expect(id('strategy-compare-table')).toHaveAttribute('aria-busy', 'false', {
    timeout: 60000,
  })
  await id('strategy-inspect-fixedReal').tap()
  const plot = id('strategy-difference-plot')
  const year = id('strategy-base-year')
  await expect(year).toHaveCount(0)
  await plot.press('End')
  await expect(inspector.getByRole('rowheader', { name: 'Budget at 90' })).toBeVisible()
  await expect(year).toHaveText('34.8%')
  await expect(id('strategy-base-held')).toHaveText('3.8%')
  await expect(year.locator('..')).toContainText('174/500')
  await plot.locator('.cf-axis-label').filter({ hasText: '60' }).tap()
  await expect(year).toHaveText('100%')
  await expect(id('strategy-preview-year')).toHaveText('100%')
  await expect(inspector.getByRole('rowheader', { name: 'Budget every year' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await expect(age).toHaveValue('60')
})

test('a first tap on the chart in the success details keeps the age scale in place', async ({
  page,
}) => {
  test.slow()
  const { id } = await compare(page, 'de', 320, 740)
  await id('withdrawal-tab-compare').tap()
  await expect(id('strategy-compare-table')).toHaveAttribute('aria-busy', 'false', {
    timeout: 60000,
  })
  await id('strategy-inspect-fixedReal').tap()
  const plot = id('strategy-difference-plot')
  const age = id('strategy-age')
  await expect(age).toHaveValue('average')
  await page.evaluate(() => document.fonts.ready)
  await plot.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(plot).toBeInViewport({ ratio: 0.99 })
  const start = (await plot.boundingBox())!
  await plot.tap({ position: { x: start.width * 0.51, y: start.height * 0.5 } })
  await expect(age).not.toHaveValue('average')
  expect(Math.abs((await plot.boundingBox())!.y - start.y)).toBeLessThan(2)
  await age.selectOption('average')
  await expect(id('strategy-base-year')).toHaveCount(0)
  expect(Math.abs((await plot.boundingBox())!.y - start.y)).toBeLessThan(2)
})
