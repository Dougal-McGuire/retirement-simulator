import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

// Playwright would scroll the control into view for a click. Check that a
// person can already see and tap it without scrolling.
async function expectUncovered(control: Locator) {
  await expect
    .poll(() =>
      control.evaluate((element) => {
        const r = element.getBoundingClientRect()
        return element.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 3))
      })
    )
    .toBe(true)
}

async function setup(page: Page, locale = 'en') {
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  const id = (key: string) => page.getByTestId(key)
  const compare = id('withdrawal-tab-compare')
  const table = id('strategy-compare-table')
  const budget = id('strategy-compare-budget')
  const entry = id('strategy-budget-target')
  const action = id('strategy-budget-ages')
  const planner = id('retirement-age-planner')
  const fields = planner.getByRole('spinbutton')
  const monthly = fields.first(),
    goal = fields.nth(1)
  const answer = planner.locator('.ws-age-lead')
  const rows = planner.getByRole('table')
  const ready = async () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  async function enter(text: string) {
    await compare.click()
    await ready()
    await budget.click()
    await entry.fill(text)
    await entry.press('Enter')
    await ready()
    await expect(action).toBeVisible()
  }
  const run = async () => expect(rows).toBeVisible({ timeout: 60000 })
  return { id, compare, entry, action, planner, monthly, goal, answer, rows, ready, enter, run }
}

test('test the same cents at different retirement ages without changing the plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  const { id, compare, entry, action, planner, monthly, answer, ready, enter, run } = await setup(
    page,
    'de'
  )
  const plan = await readPersistedState(page)
  await enter('4.200,75 €')
  await expect(action).toHaveAccessibleName(/Rentenalter.*Festbudget.*4\.200,75/)
  await expect(id('strategy-budget-adopt')).toContainText('4.200,75')
  await action.tap()
  await run()
  await expect(answer).toBeFocused()
  await expect(answer).toBeInViewport()
  await expect(monthly).toHaveValue('4200,75')
  await expect(id('age-year-budget')).toContainText(/50\.409\s*€/)
  await expect(id('age-result-rate')).toHaveText(/90,6\s*%/)
  await expect(answer.getByRole('status')).toContainText('Ziel erstmals mit 61')
  await expect(planner.locator('.ws-age-result')).toContainText('4.200,75')
  await expectUncovered(compare)

  await compare.tap()
  await ready()
  await expect(entry).toHaveValue('4.200,75')
  await action.press('Enter')
  await run()
  await expect(answer).toBeFocused()
  await expect(id('age-budget-choice')).toHaveCount(0)
  expect(await readPersistedState(page)).toEqual(plan)
  await expectNoHorizontalOverflow(page)
})

test('a different or incomplete amount needs an explicit choice and every other target survives', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 680 })
  const { id, compare, monthly, goal, enter, action, run, rows, ready, answer } = await setup(page)
  const plan = await readPersistedState(page)
  const choice = id('age-budget-choice')
  await id('withdrawal-tab-age').click()
  await run()
  await id('age-goals').click()
  await goal.fill('84')
  await id('age-planner-include-income').click()
  await monthly.fill('4.20.2')
  await expect(monthly).toHaveAttribute('aria-invalid', 'true')
  await enter('4120.27')
  await action.tap()
  await expect(choice).toBeInViewport()
  await expect(choice).toContainText('€4,120.27')
  await expect(monthly).toHaveValue('4.20.2')
  await expect(rows).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(choice).toHaveCount(0)
  await expect(monthly).toBeFocused()
  await expect(monthly).toHaveValue('4.20.2')
  await compare.tap()
  await ready()
  await action.tap()
  await expect(choice).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.setViewportSize({ width: 640, height: 320 })
  await id('age-budget-replace').tap()
  await run()
  await expect(answer).toBeFocused()
  await expect(answer).toBeInViewport()
  await expect(id('age-planner-include-income')).toHaveAttribute('aria-checked', 'false')
  await expect(goal).toHaveValue('84')
  await expect(monthly).toHaveValue('4120.27')
  await expect(id('age-year-budget')).toContainText('€49,443.24')
  expect(await readPersistedState(page)).toEqual(plan)
  await expectNoHorizontalOverflow(page)
})

test('the shortcut preserves other invalid targets and never starts a comparison until they are fixed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  const { id, action, enter, planner, monthly, goal, run, rows } = await setup(page)
  await id('withdrawal-tab-age').click()
  await run()
  await id('age-goals').click()
  await goal.fill('')
  await enter('4404.50')
  await action.press('Enter')
  await expect(monthly).toHaveValue('4404.5')
  await expect(goal).toBeFocused()
  await expect(goal).toHaveAttribute('aria-invalid', 'true')
  await expect(rows).toHaveCount(0)
  await goal.fill('90')
  await planner.getByRole('button', { name: 'Compare ages', exact: true }).click()
  await run()
  await expect(id('age-year-budget')).toContainText('€52,854')
  await expect(id('strategy-budget-adopt')).toBeHidden()
  expect((await readPersistedState(page))?.draft).toBeNull()
  await expectNoHorizontalOverflow(page)
})

test('use the original annual budget or the explicitly tested cents even when the displayed monthly amounts match', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  const { id, compare, entry, monthly, action, run, ready } = await setup(page)
  const plan = await readPersistedState(page)
  const annual = id('age-year-budget')
  await compare.tap()
  await ready()
  await id('strategy-compare-budget').tap()
  await expect(id('strategy-budget-adopt')).toHaveCount(0)
  await expect(action).toBeVisible()
  await action.tap()
  await run()
  await expect(monthly).toHaveValue('5241.67')
  await expect(annual).toContainText('€62,900')
  await expectUncovered(compare)
  await expect(annual).not.toContainText('.04')
  await compare.tap()
  await ready()
  await entry.fill('5241.67')
  await entry.press('Enter')
  await ready()
  await action.tap()
  const choice = id('age-budget-choice')
  await expect(choice).toBeInViewport()
  await expect(choice).toContainText('€62,900.04')
  await expect(choice).toContainText(/€62,900\s/)
  await id('age-budget-replace').tap()
  await run()
  await expect(annual).toContainText('€62,900.04')
  expect(await readPersistedState(page)).toEqual(plan)
  await expectNoHorizontalOverflow(page)
})

test('keep the unfinished amount visible on return in landscape', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  const { id, monthly, enter, action, run } = await setup(page, 'de')
  await id('withdrawal-tab-age').click()
  await run()
  await id('age-goals').click()
  await monthly.fill('4.20.2')
  await enter('4200,75')
  await action.tap()
  await expect(id('age-budget-choice')).toBeFocused()
  await id('age-budget-keep').click()
  await expect(monthly).toBeFocused()
  await expect(monthly).toHaveValue('4.20.2')
  await expect(monthly).toHaveAttribute('aria-invalid', 'true')
  await expectUncovered(monthly)
  await expectNoHorizontalOverflow(page)
})
