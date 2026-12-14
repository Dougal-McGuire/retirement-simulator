import type { Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  readPersistedState,
  openSection,
  successRate,
  waitForResults,
} from './helpers/workspace'

test.use({ hasTouch: true })
async function trial(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto(`/${lang}`)
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  await openSection(page, 'levers')
  await page.getByTestId('combine-levers').tap()
  const panel = page.getByTestId('combined-impact')
  const result = panel.getByTestId('combined-outcome')
  const ready = async () => {
    await expect(result).toHaveAttribute('data-rate', /\d/, { timeout: 45000 })
    return result.getAttribute('data-rate')
  }
  await ready()
  return { panel, ready }
}

test('a spending cut shows both monthly amounts and avoids subtracting coverage for different targets', async ({
  page,
}) => {
  test.slow()
  const { panel, ready } = await trial(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  const budget = panel.getByTestId('trial-budget')
  const original = budget.getByTestId('trial-budget-draft')
  const projected = budget.getByTestId('trial-budget-next')
  const delta = budget.getByTestId('trial-budget-change')
  await expect(original).toContainText(/25,6.*5\.241,67.*128 von 500/)
  await expect(projected).toContainText(/65,2.*4\.717,50.*326 von 500/)
  await expect(delta).toContainText('Betrag geändert')
  await expect(delta).not.toContainText('Pkt.')
  await expect(budget).toContainText('62')
  await expect(budget).toContainText('64')
  await page.setViewportSize({ width: 320, height: 320 })
  await expect
    .poll(() =>
      budget.evaluate((row) => {
        row.scrollIntoView({ block: 'center', behavior: 'instant' })
        const visible = row.closest('#combine-scroll')!.getBoundingClientRect()
        const { top, bottom } = row.getBoundingClientRect()
        return Math.max(visible.top - top, bottom - visible.bottom)
      })
    )
    .toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 1194, height: 834 })
  await panel.getByTestId('combine-lowerSpending').uncheck()
  await ready()
  await expect(projected).toContainText(/46,4.*5\.241,67.*232 von 500/)
  await expect(delta).toContainText('+20,8 Pkt.')
  await panel.getByTestId('combine-laterRetirement').uncheck()
  await ready()
  await expect(projected).toContainText(/28,2.*141 von 500/)
  await expect(delta).toContainText('+2,6 Pkt.')
  await panel.getByTestId('combine-moreSavings').uncheck()
  await expect(projected).not.toContainText('141')
  await expect(delta).not.toContainText('Pkt.')
  await expect(original).toContainText(/128 von 500/)
  await expect(panel.getByTestId('combine-apply')).toBeDisabled()
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('the trial uses the same personal minimum before and after a spending change and on the applied plan', async ({
  page,
}) => {
  test.slow()
  const { panel } = await trial(page, 'en', 320, 740)
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    for (const params of [
      data.state.params,
      ...data.state.plans.map((p: { params: object }) => p.params),
    ])
      params.lifestyleFloorMonthlyReal = 2500
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await waitForResults(page)
  await openSection(page, 'levers')
  await page.getByTestId('combine-levers').tap()
  const ready = panel.getByTestId('combined-outcome')
  await expect(ready).toHaveAttribute('data-rate', /\d/, { timeout: 45000 })
  const budget = panel.getByTestId('trial-budget')
  await expect(budget).toContainText('Minimum met every year')
  await expect(budget.getByTestId('trial-budget-draft')).toContainText(/94\.2%.*2,500.*471 of 500/)
  await expect(budget.getByTestId('trial-budget-next')).toContainText(/99\.2%.*2,500.*496 of 500/)
  await expect(budget.getByTestId('trial-budget-change')).toContainText('+5')
  await expectNoHorizontalOverflow(page)
  await panel.getByTestId('combine-apply').tap()
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe('94.6')
  await openSection(page, 'result')
  await expect(page.getByTestId('result-budget')).toContainText('496 of 500')
})

test('removing all expenses cannot turn a missing reference into perfect coverage', async ({
  page,
}) => {
  const { panel, ready } = await trial(page, 'en', 568, 320)
  const picker = panel.getByTestId('trial-spending-cut')
  await picker.selectOption('100')
  await ready()
  const budget = panel.getByTestId('trial-budget')
  await expect(budget.getByTestId('trial-budget-next')).toContainText('No budget')
  await expect(budget).not.toContainText('500 of 500')
  await expect(budget.getByTestId('trial-budget-draft')).toContainText('128 of 500')
  await expect(budget.getByTestId('trial-budget-change')).not.toContainText('+')
  await expectNoHorizontalOverflow(page)
})
