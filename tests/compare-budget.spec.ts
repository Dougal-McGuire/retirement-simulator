import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'

test.use({ hasTouch: true })

async function compared(page: Page) {
  const view = await enterCompare(page)
  const names = view.getByTestId('compare-plan-result')
  const amounts = view.getByTestId('compare-budget-plan')
  await expect(names).toHaveCount(2, { timeout: 45000 })
  return { view, names, amounts }
}
test('tap annual spending coverage for either plan and return to the same comparison', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await page.getByTestId('plan-menu-trigger').click()
  await page.getByTestId('plan-menu-duplicate').click()
  await page.locator('#plan-menu-duplicate-name').press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await waitForResults(page)
  await page.getByTestId('editor-retirementAge-increase').tap()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', '92.6')
  const before = await readPersistedState(page)
  const { amounts, names, view } = await compared(page)
  await expect(amounts).toHaveCount(2)
  await expect(amounts.first()).toHaveAccessibleName(
    /Budget jedes Jahr gedeckt.*5,6.*5\.241,67.*28 von 500/
  )
  await expect(amounts.last()).toHaveAccessibleName(/3,8.*5\.241,67.*19 von 500/)
  await expect(amounts.last().locator('.compare-delta')).toContainText('−1,8 Pkt.')
  // The reference column has no change underneath. Its figures still
  // belong on the same line as the corresponding alternative.
  const offsets = await view.locator('.compare-outcomes tbody tr').evaluateAll((rows) =>
    rows.map((row) => {
      const positions = [...row.querySelectorAll('td strong')].map(
        (value) => value.getBoundingClientRect().top
      )
      return Math.max(...positions) - Math.min(...positions)
    })
  )
  expect(offsets.length).toBeGreaterThan(0)
  expect(Math.max(...offsets)).toBeLessThanOrEqual(1)
  await amounts.last().press('Enter')
  const label = await names.last().locator('span').first().innerText()
  await expect(page.getByTestId('breakdown-plan')).toContainText(label)
  await expect(page.getByTestId('breakdown-budget')).toContainText('19 von 500')
  await expect(page.getByTestId('breakdown-change')).toHaveCount(0)
  await page.getByTestId('breakdown-views').getByRole('radio').last().tap()
  await page.getByTestId('breakdown-age').selectOption('78')
  await expect(page.getByTestId('breakdown-met')).toHaveText('245 von 500')
  await page.keyboard.press('Escape')
  await expect(amounts.last()).toBeFocused()
  await expect(amounts.last()).toBeInViewport()
  expect(await readPersistedState(page)).toEqual(before)
  await view.getByTestId('compare-final').tap()
  await expect(amounts.first()).toHaveAccessibleName(/346 von 5\.000/, { timeout: 60000 })
  await expect(amounts.last()).toHaveAccessibleName(/185 von 5\.000/)
  await amounts.first().tap()
  await expect(page.getByTestId('breakdown-budget')).toContainText('346 von 5.000')
  await page.getByTestId('breakdown-close').tap()
  await expect(amounts.first()).toBeFocused()
})

test('different minimums show their own amounts and counts, with no cross-target gain', async ({
  page,
}) => {
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const value = JSON.parse(localStorage.getItem(key)!)
    for (const plan of value.state.plans)
      if (plan.id !== value.state.activePlanId) plan.params.lifestyleFloorMonthlyReal = 2500
    localStorage.setItem(key, JSON.stringify(value))
  })
  await page.reload()
  await waitForResults(page)
  const { view, amounts, names } = await compared(page)
  await expect(amounts.first()).toHaveAccessibleName(
    /Budget met every year.*3\.8%.*5,241\.67.*19 of 500/
  )
  await expect(amounts.last()).toHaveAccessibleName(
    /Minimum met every year.*89\.4%.*2,500.*447 of 500/
  )
  await expect(view.getByTestId('compare-budget').locator('.compare-delta')).toHaveCount(0)
  await view.getByRole('button', { name: /Add plan/ }).tap()
  await expect(names).toHaveCount(3, { timeout: 30000 })
  await expect(amounts).toHaveCount(3)
  await page.setViewportSize({ width: 320, height: 740 })
  const third = amounts.last()
  await expect(third).toHaveAccessibleName(/Minimum met every year/)
  await expect(third).toBeInViewport({ ratio: 1 })
  expect((await third.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await third.tap()
  await expect(page.getByTestId('breakdown-budget')).toContainText('447 of 500')
  await expect(page.getByTestId('breakdown-status')).toContainText('Your monthly minimum')
  await expect(page.getByTestId('breakdown-explanation')).toContainText('9')
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('breakdown-close').tap()
  await expect(third).toBeFocused()
  await expectNoHorizontalOverflow(page)
})

test('there is no point change across unequal plan horizons', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  for (const [key, value] of [
    ['currentAge', '58'],
    ['endAge', '82'],
  ]) {
    const field = page.locator('#editor-' + key)
    await field.fill(value)
    await field.blur()
  }
  const { view, amounts } = await compared(page)
  await expect(amounts.first()).toHaveAccessibleName(/0\.2%.*1 of 500/)
  await expect(amounts.last()).toHaveAccessibleName(/19 of 500/)
  await expect(view.getByTestId('compare-budget').locator('.compare-delta')).toHaveCount(0)
})

test('pressing the add-plan button after scrolling in landscape keeps it under the pointer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const { amounts, names, view } = await compared(page)
  await expect(amounts).toHaveCount(2)
  const add = view.getByRole('button', { name: /Add plan/ })
  // The dock can scroll off this short screen. Pause partway, with the
  // plan buttons still visible below the toolbar.
  await add.evaluate((button) =>
    window.scrollTo({ top: button.getBoundingClientRect().height * 0.8, behavior: 'instant' })
  )
  const point = await add.evaluate((button) => {
    const r = button.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    return { x, y, visible: button.contains(document.elementFromPoint(x, y)) }
  })
  expect(point.visible).toBe(true)
  await page.mouse.click(point.x, point.y)
  await expect(names).toHaveCount(3, { timeout: 15000 })
  await expect(amounts).toHaveCount(3)
})
