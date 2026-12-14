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

test('changing the percentage respects protected bills and applies the same amounts and result', async ({
  page,
}) => {
  test.slow()
  const { panel, toggle, bill, ready } = await trial(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  const picker = panel.getByTestId('trial-spending-cut')
  const enabled = panel.getByTestId('combine-lowerSpending')
  await expect(picker).toHaveValue('10')
  await expect(picker).toHaveAccessibleName('Ausgaben senken um')
  const initial = await ready()
  await enabled.focus()
  await enabled.press('Tab')
  await expect(picker).toBeFocused()
  // The outline follows focus from the checkbox to the amount picker.
  await expect(picker.locator('..')).toHaveCSS('outline-style', 'solid')
  await expect(picker.locator('..').locator('..')).toHaveCSS('outline-style', 'none')
  await picker.selectOption('5')
  await expect(picker).toBeFocused()
  await expect(enabled).toBeChecked()
  await expect(enabled).toHaveAccessibleName(/5 %/)
  await expect(enabled).toHaveAccessibleDescription(/5\.242.*4\.980/)
  const five = await ready()
  expect(five).not.toEqual(initial)
  await toggle.press('Enter')
  const care = bill('demo-care').getByRole('checkbox')
  await expect(care).toHaveAccessibleName('Pflegekosten um 5 % senken')
  await expect(care).toHaveAccessibleDescription(/2.200.*2.090/)
  await care.uncheck()
  await picker.selectOption('15')
  await expect(care).not.toBeChecked()
  await expect(enabled).toHaveAccessibleName(/Einzelne.*15 %/)
  await expect(bill('food').locator('dd')).toHaveText(['1.200 €', '1.020 €', '−180 €'])
  await expect(bill('demo-care').locator('dd')).toHaveText(['2.200 €', '2.200 €', '±0 €'])
  const rate = await ready()
  expect(rate).not.toBe(five)
  expect(await readPersistedState(page)).toEqual(before)
  await panel.getByTestId('combine-apply').click()
  const undo = page.getByTestId('combined-applied-toast-undo')
  await expect(undo).toBeVisible()
  const state = await readPersistedState(page)
  expect(state?.working?.cashFlows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'demo-care', amount: 2200 }),
      expect.objectContaining({ id: 'food', amount: 1020 }),
      expect.objectContaining({ id: 'demo-roof', amount: 28000 }),
    ])
  )
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(rate)
  await undo.click()
  await expect.poll(() => readPersistedState(page)).toEqual(before)
})

test('a different cut is labelled in the proposed name and saving a copy keeps the working plan intact', async ({
  page,
}) => {
  test.slow()
  const { panel, toggle, bill, ready } = await trial(page, 'en', 320, 740)
  const before = await readPersistedState(page)
  const picker = panel.getByTestId('trial-spending-cut')
  const enabled = panel.getByTestId('combine-lowerSpending')
  await expect(picker).toHaveAccessibleName('Cut spending by')
  await enabled.uncheck()
  await picker.selectOption('7')
  await expect(enabled).toBeChecked()
  await expect(enabled).toHaveAccessibleName(/7%/)
  await toggle.tap()
  await expect(bill('demo-care').getByRole('checkbox')).toHaveAccessibleDescription(/2,200.*2,046/)
  await expectNoHorizontalOverflow(page)
  await ready()
  await panel.getByTestId('combine-save').tap()
  const name = page.locator('#scenario-plan-name')
  await expect(name).toHaveValue(/7%/)
  await expect(page.getByTestId('scenario-plan-changes')).toContainText('€2,046')
  await name.fill('Seven')
  await page.getByTestId('scenario-plan-confirm').tap()
  await expect(panel).not.toBeVisible()
  expect(await readPersistedState(page)).toEqual(before)
  const proposal = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans.find(
        (p: { name: string }) => p.name === 'Seven'
      ).params
  )
  expect(proposal.cashFlows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'demo-care', amount: 2046 }),
      expect.objectContaining({ id: 'health', amount: 1209 }),
      expect.objectContaining({ id: 'demo-roof', amount: 28000 }),
    ])
  )
})

async function smallTrial(page: Page, annual: number) {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/en/simulation')
  await waitForResults(page)
  await page.evaluate((annual) => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    const bills = [
      { id: 'rent', name: 'Rent', amount: 1000, interval: 'monthly' },
      { id: 'fee', name: 'Membership', amount: annual, interval: 'annual' },
    ]
    for (const params of [data.state.params, data.state.plans[0].params]) {
      params.customExpenses = bills
      params.cashFlows = bills.map(({ id, name, amount, interval }) => ({
        id,
        name,
        amount,
        kind: 'expense',
        frequency: interval,
      }))
      params.monthlyPension = 0
    }
    localStorage.setItem(key, JSON.stringify(data))
  }, annual)
  await page.reload()
  await waitForResults(page)
  await openSection(page, 'levers')
  await page.getByTestId('combine-levers').tap()
  const panel = page.getByTestId('combined-impact')
  const choices = panel.getByTestId('spending-changes')
  await choices.locator('summary').tap()
  await choices.locator('[data-expense="rent"]').getByRole('checkbox').uncheck()
  const amount = panel.getByTestId('combine-lowerSpending')
  const fee = choices.locator('[data-expense="fee"]')
  return { panel, amount, fee }
}

test('a one-euro annual change stays visible in the monthly preview and leaves the other bill alone', async ({
  page,
}) => {
  test.slow()
  const { amount, fee } = await smallTrial(page, 12)
  await expect(fee.locator('dd')).toHaveText(['€12', '€11', '−€1'])
  await expect(amount).toHaveAccessibleDescription(/€1,001\.00 → €1,000\.92/)
  await expectNoHorizontalOverflow(page)
})
test('when even monthly cents coincide, show the annual change on a small imported bill', async ({
  page,
}) => {
  test.slow()
  const { panel, amount, fee } = await smallTrial(page, 1.2)
  await panel.getByTestId('trial-spending-cut').selectOption('1')
  await expect(fee.locator('dd')).toHaveText(['€1.20', '€1.19', '−€0.01'])
  await expect(amount).toHaveAccessibleDescription(/€12,001\.20 → €12,001\.19 per year/)
  await expectNoHorizontalOverflow(page)
})
