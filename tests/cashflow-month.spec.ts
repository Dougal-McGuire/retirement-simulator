import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function ledger(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#cashflow`)
  const id = (key: string) => page.getByTestId(key)
  const year = id('cashflow-year-select'),
    measure = id('cashflow-measure')
  const value = id('cashflow-value'),
    chart = id('cashflow-bars')
  const monthly = id('cashflow-month')
  await expect(year).toHaveValue('60')
  await expect(monthly).toBeVisible()
  return { id, year, measure, value, chart, monthly }
}

test('the monthly equivalent uses unrounded ledger amounts and follows the selected age, measure and currency', async ({
  page,
}) => {
  const { id, year, measure, value, chart, monthly } = await ledger(page, 'de', 1194, 834)
  const previous = await readPersistedState(page)
  await expect(value).toHaveText(/74\.747\s€/)
  await expect(monthly).toContainText(/6\.228,90\s€/)
  await expect(chart).toHaveAttribute('aria-valuetext', /60.*74\.747.*Monat.*6\.228,90/)
  await year.selectOption('68')
  await expect(value).toHaveText(/36\.579\s€/)
  await expect(monthly).toContainText(/3\.048,23\s€/)
  await measure.selectOption('incomeGross')
  await expect(monthly).toContainText(/5\.000,00\s€/)
  await id('display-toggle').getByRole('radio').last().click()
  await expect(monthly).toContainText(/3\.631,01\s€/)
  await chart.press('ArrowLeft')
  await expect(year).toHaveValue('67')
  await expect(monthly).toContainText(/3\.722,98\s€/)
  await expect(chart).toHaveAttribute('aria-valuetext', /67.*3\.722,98/)
  expect(await readPersistedState(page)).toEqual(previous)
})

test('the monthly mean on a narrow phone excludes stock balances and stays separate from the gap in affected paths', async ({
  page,
}) => {
  const { id, year, chart, measure, monthly } = await ledger(page, 'en', 320, 740)
  await measure.selectOption('shortfall')
  await year.selectOption('65')
  await expect(monthly).toContainText(/€0\.00/)
  await expect(monthly).not.toContainText('<')
  await year.selectOption('68')
  await expect(monthly).toContainText(/€6\.64/)
  await expect(id('cashflow-gap-month')).toHaveText(/€1,661\.03/)
  await expect(chart).toHaveAttribute('aria-valuetext', /68.*€80.*€6\.64.*month/)
  await expectNoHorizontalOverflow(page)
  await measure.selectOption('closingAssets')
  await expect(monthly).toHaveCount(0)
  await expect(chart).not.toHaveAttribute('aria-valuetext', /month/i)
  await measure.selectOption('portfolioWithdrawal')
  await chart.press('End')
  await expect(monthly).toContainText(/€10,302\.39/)
  await expectNoHorizontalOverflow(page)
  await id('cashflow-sum').tap()
  await expect(monthly).toHaveCount(0)
  await expect(chart).toHaveCount(0)
  await id('cashflow-retirement').tap()
  await expect(monthly).toContainText(/€6,228\.90/)
})
