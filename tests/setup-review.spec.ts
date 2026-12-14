import type { Locator, Page } from '@playwright/test'
import { test, expect, expectNoHorizontalOverflow, readPersistedState } from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

async function finish(page: Page) {
  await page.locator('.setup-steps button').last().tap()
  await page.locator('.theme-wizard-actions button').last().tap()
  const dialog = page.getByTestId('wizard-finish-dialog')
  await expect(dialog).toBeVisible()
  return dialog
}

async function startWithSavedAge(page: Page, lang: string, width: number, height: number) {
  await setup(page, lang, width, height)
  await page.getByTestId('retirementAge-increase').tap()
  await finish(page)
  await expect(page.locator('#wizard-plan-name')).toHaveValue('')
  await page.getByTestId('wizard-finish-continue').tap()
  await expect(page).toHaveURL(new RegExp('/' + lang + '/simulation$'), { timeout: 30000 })
  const saved = await readPersistedState(page)
  expect(saved?.storedPlan?.retirementAge).toBe(61)
  expect(saved?.draft).toBeNull()
  const state = await setup(page, lang, width, height)
  await expect(page.locator('#retirementAge-input')).toHaveValue('61')
  return state
}

async function visible(action: Locator) {
  await expect(action).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() =>
      action.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return [rect.top + 2, rect.bottom - 2].every((y) =>
          el.contains(document.elementFromPoint(rect.x + rect.width / 2, y))
        )
      })
    )
    .toBe(true)
}

test('returning to a plan saved under its original name offers a copy and keeps the original age', async ({
  page,
}) => {
  test.slow()
  const { overview } = await startWithSavedAge(page, 'de', 1194, 834)
  await page.getByTestId('retirementAge-increase').tap()
  const dialog = await finish(page)
  const copy = dialog.getByTestId('wizard-finish-new')
  await expect(copy).toBeEnabled()
  await expect(overview).toContainText('Zur Übersicht')
  await expect(page.locator('#wizard-plan-name')).toHaveCount(0)
  const review = dialog.getByTestId('setup-changes-open')
  await expect(review).toHaveAccessibleName(/1 Änderung/)
  await review.tap()
  const back = page.getByTestId('setup-changes-back')
  await visible(back)
  // The dialog also has an icon-only close button. Its square size must not
  // constrain the German footer label or push it over the change list.
  const label = await back.boundingBox()
  expect(label!.width).toBeGreaterThan(label!.height)
  const changes = page.getByTestId('setup-change-list')
  await expect(changes.getByRole('listitem')).toHaveCount(1)
  await expect(changes).toContainText('61')
  await expect(changes).toContainText('62')
  await page.keyboard.press('Escape')
  await expect(review).toBeFocused()
  await copy.tap()
  await page.locator('#wizard-new-plan-name').fill('Ruhestand mit 62')
  await page.locator('#wizard-new-plan-name').press('Enter')
  await expect(page).toHaveURL(/\/de\/simulation$/, { timeout: 30000 })
  const plans = await page.evaluate(
    () => JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans
  )
  expect(plans).toHaveLength(2)
  expect(plans[0]).toMatchObject({ nameKey: 'base', params: { retirementAge: 61 } })
  expect(plans[1]).toMatchObject({ name: 'Ruhestand mit 62', params: { retirementAge: 62 } })
})

test('the first review keeps a typed plan name and shows all edited values before saving', async ({
  page,
}) => {
  test.slow()
  const { steps } = await setup(page, 'en', 320, 568)
  await page.locator('#endAge').fill('92')
  await page.getByTestId('retirementAge-increase').tap()
  await steps.nth(1).tap()
  await page.locator('#currentAssets').fill('510500')
  await page.locator('#annualSavingsGrowthRate').fill('2.125')
  await steps.last().tap()
  await page.locator('#averageROI-input').fill('7.04')
  await page.locator('#averageInflation-input').fill('2.51')
  const dialog = await finish(page)
  const name = page.locator('#wizard-plan-name')
  await name.fill('Our draft')
  await name.blur()
  const review = dialog.getByTestId('setup-changes-open')
  await expect(review).toHaveAccessibleName('Review 6 changes')
  await visible(review)
  await review.tap()
  const list = page.getByTestId('setup-change-list')
  await expect(list.getByRole('listitem')).toHaveCount(6)
  await expect(list).toContainText('510,500')
  await expect(list).toContainText(/2\.125\s*%/)
  await expect(list).toContainText(/7\.04\s*%/)
  await expect(list).toContainText(/2\.51\s*%/)
  const region = page.getByTestId('setup-changes').getByRole('region')
  await expect(region).toBeFocused()
  await page.keyboard.press('End')
  await expect(list.getByRole('listitem').last()).toBeInViewport({ ratio: 1 })
  const back = page.getByTestId('setup-changes-back')
  await visible(back)
  await expectNoHorizontalOverflow(page)
  await back.tap()
  await expect(review).toBeFocused()
  await expect(name).toHaveValue('Our draft')
  expect((await readPersistedState(page))?.storedPlan?.retirementAge).toBe(60)
  await dialog.getByTestId('wizard-finish-continue').tap()
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Our draft', { timeout: 30000 })
  expect((await readPersistedState(page))?.storedPlan?.retirementAge).toBe(61)
})

test('an unchanged saved base plan skips naming and review, then allows a deliberate update on a short screen', async ({
  page,
}) => {
  test.slow()
  await startWithSavedAge(page, 'en', 568, 320)
  const dialog = await finish(page)
  const update = dialog.getByTestId('wizard-finish-update')
  await expect(update).toHaveText('View results')
  await expect(dialog.getByTestId('setup-changes-open')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.theme-wizard-actions button').last()).toBeFocused()
  await page.locator('#averageInflation-input').fill('2.33')
  await finish(page)
  await expect(update).toHaveText('Update plan')
  const review = dialog.getByTestId('setup-changes-open')
  await visible(update)
  await visible(review)
  await review.tap()
  await expect(page.getByTestId('setup-change-list')).toContainText(/2\.33\s*%/)
  await visible(page.getByTestId('setup-changes-back'))
  await page.getByTestId('setup-changes-back').tap()
  await expect(review).toBeFocused()
  await expectNoHorizontalOverflow(page)
  const state = await readPersistedState(page)
  expect(state?.storedPlan?.averageInflation).toBeCloseTo(0.025)
  await update.tap()
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  const saved = await readPersistedState(page)
  expect(saved?.storedPlan?.averageInflation).toBeCloseTo(0.0233)
  expect(saved?.draft).toBeNull()
})

test('saving the original age again still leaves a returning plan with update and copy choices', async ({
  page,
}) => {
  test.slow()
  await startWithSavedAge(page, 'en', 390, 844)
  await page.getByTestId('retirementAge-decrease').tap()
  await finish(page)
  await page.getByTestId('wizard-finish-update').tap({ timeout: 10000 })
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  await setup(page, 'en', 390, 844)
  await expect(page.locator('#retirementAge-input')).toHaveValue('60')
  await page.getByTestId('retirementAge-increase').tap()
  await finish(page)
  await expect(page.getByTestId('wizard-finish-new')).toBeEnabled()
  await expect(page.getByTestId('wizard-finish-update')).toHaveText('Update plan')
})

test('closing the review respects a field selected as soon as the dialog leaves the page', async ({
  page,
}) => {
  test.slow()
  await startWithSavedAge(page, 'en', 568, 320)
  const dialog = await finish(page)
  const field = page.locator('#averageInflation-input')
  await expect(dialog.getByTestId('wizard-finish-update')).toHaveText('View results')
  // Choose the next field between removal and the dialog's deferred
  // return of focus. This makes the fast keyboard path deterministic.
  await dialog.evaluate((review) => {
    const input = document.getElementById('averageInflation-input')!
    const removed = new MutationObserver(() => {
      if (review.isConnected) return
      removed.disconnect()
      input.focus()
    })
    removed.observe(document.body, { childList: true })
  })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  // Keyboard input goes to the user's selection. A locator fill would
  // move focus back to the input and could hide the interruption.
  await page.keyboard.type('2.33')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('2.33')
  const next = await finish(page)
  await expect(next.getByTestId('wizard-finish-update')).toHaveText('Update plan')
  await next.getByTestId('setup-changes-open').tap()
  await expect(page.getByTestId('setup-change-list')).toContainText(/2\.33\s*%/)
  expect((await readPersistedState(page))?.storedPlan?.averageInflation).toBeCloseTo(0.025)
})
