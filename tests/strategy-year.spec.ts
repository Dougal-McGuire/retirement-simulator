import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  readPersistedState,
  openSection,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

function readers(page: Page) {
  const id = (name: string) => page.getByTestId(name)
  const rules = id('withdrawal-tab-compare')
  const age = id('strategy-compare-age')
  const table = id('strategy-compare-table')
  const band = id('withdrawal-tab-corridor')
  const plot = id('spending-corridor-chart').getByRole('combobox')
  const assets = id('fan-chart').getByRole('combobox')
  const ledger = id('cashflow-year-select')
  const compare = async (year: string) => {
    await rules.tap()
    await expect(age).toHaveValue(year)
    await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  }
  return { id, plot, band, assets, age, ledger, compare }
}

test('the rules follow the chosen retirement year and return the inspected year to assets and cash flow', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { id, plot, band, assets, age, ledger, compare } = readers(page)
  const before = await readPersistedState(page)
  await plot.selectOption('78')
  const amount = await id('corridor-median').innerText()
  await compare('78')
  await id('strategy-monthly-fixedReal').tap()
  await expect(id('strategy-base-nominal')).toHaveText(amount)
  await id('strategy-difference-plot').press('End')
  await expect(id('strategy-age')).toHaveValue('90')
  await page.keyboard.press('Escape')
  await expect(age).toHaveValue('90')
  await band.tap()
  await expect(plot).toHaveValue('90')
  await openSection(page, 'cashflow')
  await expect(ledger).toHaveValue('90')
  await ledger.selectOption('71')
  await openSection(page, 'withdrawal')
  await compare('71')
  await age.selectOption('75')
  await openSection(page, 'result')
  await expect(assets).toHaveValue('75')
  expect(await readPersistedState(page)).toEqual(before)
})

test('choosing the retirement average keeps the pinned year for other views until another year is picked', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const { id, plot, band, assets, age, compare } = readers(page)
  await compare('average')
  await age.selectOption('80')
  await age.selectOption('average')
  await band.tap()
  await expect(plot).toHaveValue('80')
  await compare('average')
  await id('strategy-compare-history').tap()
  await expect(age).toHaveValue('60')
  await band.tap()
  await expect(plot).toHaveValue('80')
  await plot.selectOption('72')
  await compare('72')
  await id('strategy-compare-history').tap()
  await expect(age).toHaveValue('72')
  await openSection(page, 'result')
  await expect(assets).toHaveValue('72')
  await assets.selectOption('56')
  await openSection(page, 'withdrawal')
  await expect(age).toHaveValue('average')
  await openSection(page, 'result')
  await expect(assets).toHaveValue('56')
  await expectNoHorizontalOverflow(page)
})
