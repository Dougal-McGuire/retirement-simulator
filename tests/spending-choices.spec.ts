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
  const choices = panel.getByTestId('spending-changes')
  const toggle = choices.locator('summary')
  const result = panel.getByTestId('combined-outcome')
  const ready = async () => {
    await expect(result).toHaveAttribute('data-rate', /\d/, { timeout: 45000 })
    return result.getAttribute('data-rate')
  }
  await ready()
  const bill = (id: string) => choices.locator(`[data-expense="${id}"]`)
  return { panel, choices, toggle, bill, ready }
}

test('protecting a scheduled expense recalculates the result even when the monthly headline is identical', async ({
  page,
}) => {
  test.slow()
  const { panel, toggle, bill, ready } = await trial(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  const summary = panel.getByTestId('combine-lowerSpending')
  await panel.getByTestId('combine-laterRetirement').uncheck()
  await panel.getByTestId('combine-moreSavings').uncheck()
  const initial = await ready()
  await toggle.focus()
  await toggle.press('Enter')
  const care = bill('demo-care').getByRole('checkbox')
  await expect(care).toHaveAccessibleName('Pflegekosten um 10 % senken')
  await expect(care).toHaveAccessibleDescription(/Alter 82–90.*Monatlich.*2.200.*1.980/)
  await care.focus()
  await care.press('Space')
  await expect(care).toBeFocused()
  await expect(toggle).toHaveText('8 von 9 Ausgaben ausgewählt')
  await expect(summary).toHaveAccessibleDescription(/5\.242.*4\.718.*pro Monat$/)
  await expect(bill('demo-care').locator('dd')).toHaveText(['2.200 €', '2.200 €', '±0 €'])
  const rate = await ready()
  expect(rate).not.toEqual(initial)
  expect(await readPersistedState(page)).toEqual(before)
  await panel.getByTestId('combine-apply').click()
  const undo = page.getByTestId('combined-applied-toast-undo')
  await expect(undo).toBeVisible()
  const state = await readPersistedState(page)
  expect(state?.working?.cashFlows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'demo-care', amount: 2200 }),
      expect.objectContaining({ id: 'health', amount: 1170 }),
      expect.objectContaining({ id: 'demo-roof', amount: 28000 }),
    ])
  )
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(rate)
  await undo.click()
  await expect.poll(() => readPersistedState(page)).toEqual(before)
})

test('a single annual bill can be tried and saved separately with no change to the original', async ({
  page,
}) => {
  test.slow()
  const { panel, toggle, bill, ready } = await trial(page, 'en', 320, 740)
  const before = await readPersistedState(page)
  await panel.getByTestId('combine-laterRetirement').uncheck()
  await panel.getByTestId('combine-moreSavings').uncheck()
  await toggle.tap()
  const all = panel.getByTestId('spending-select-all')
  await all.tap()
  await expect(toggle).toHaveText('0 of 9 expenses selected')
  await expect(panel.getByTestId('combine-lowerSpending')).not.toBeChecked()
  await expect(panel.getByTestId('combine-apply')).toBeDisabled()
  await expect(panel.getByTestId('combine-save')).toBeDisabled()
  const vacation = bill('vacations')
  await vacation.locator('label').tap()
  await expect(toggle).toHaveText('1 of 9 expenses selected')
  await expect(vacation.locator('dd')).toHaveText(['€12,000', '€10,800', '−€1,200'])
  const rate = await ready()
  await expectNoHorizontalOverflow(page)
  await panel.getByTestId('combine-jump').tap()
  await expect(panel.locator('#combination-result')).toBeInViewport()
  await panel.getByTestId('combine-save').tap()
  const changes = page.getByTestId('scenario-plan-changes')
  await expect(changes).toContainText('€10,800')
  await expect(changes).not.toContainText('Health insurance')
  await expect(changes).not.toContainText('Care costs')
  const name = page.locator('#scenario-plan-name')
  await expect(name).toHaveValue(/1 expense −10%/)
  await page.keyboard.press('Escape')
  await expect(vacation.getByRole('checkbox')).toBeChecked()
  expect(await ready()).toBe(rate)
  await all.tap()
  await expect(toggle).toHaveText('9 of 9 expenses selected')
  await all.tap()
  await vacation.locator('label').tap()
  expect(await ready()).toBe(rate)
  await panel.getByTestId('combine-save').tap()
  await name.fill('Annual bill')
  await page.getByTestId('scenario-plan-confirm').tap()
  await expect(panel).not.toBeVisible()
  expect(await readPersistedState(page)).toEqual(before)
  const flows = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans.find(
        (p: { name: string }) => p.name === 'Annual bill'
      ).params.cashFlows
  )
  expect(flows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'vacations', amount: 10800 }),
      expect.objectContaining({ id: 'demo-care', amount: 2200 }),
      expect.objectContaining({ id: 'health', amount: 1300 }),
    ])
  )
})
