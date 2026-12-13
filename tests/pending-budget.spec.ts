import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  openSection,
  openPlanMenu,
  readPersistedState,
  test,
  waitForLeversMeasured,
} from './helpers/workspace'

const grocery = (page: Page) => page.getByTestId('cashflow-row-food')
const amountButton = (page: Page) => grocery(page).getByRole('button', { name: /Change amount/ })
const detail = (page: Page) => page.locator('#cashflow-amount-food')

async function editFood(page: Page, amount: string) {
  await openPanel(page, 'flows')
  await grocery(page)
    .getByRole('button', { name: /^Edit:/ })
    .click()
  await detail(page).fill(amount)
}

async function savedFood(page: Page, amount: number, retirementAge = 60) {
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      draft: null,
      storedPlan: {
        retirementAge,
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount })]),
      },
    })
}

test('the save shortcut includes a focused quick amount and the other changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await openPanel(page, 'flows')
  await amountButton(page).click()
  const input = grocery(page).getByRole('textbox')
  await input.fill('736')
  await input.press('Control+s')
  await savedFood(page, 736, 61)
  await expect(amountButton(page)).toBeFocused()
  await expect(amountButton(page)).toContainText('736')
  await expect(page.getByTestId('bar-saved')).toBeVisible()
  await amountButton(page).click()
  await input.fill('0')
  await input.press('Meta+s')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toBeFocused()
  await input.fill('738')
  await input.press('Meta+s')
  await savedFood(page, 738, 61)
})

test('the plan bar notices a pending item and Save includes the whole form', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await editFood(page, '819')
  await page.locator('#cashflow-name-food').fill('Meals')
  await page.locator('#cashflow-start-food').fill('62')
  await expect(page.getByTestId('cashflow-save-food')).toHaveAccessibleName('Apply item')
  await expect(page.getByTestId('bar-saved')).toHaveCount(0)
  const save = page.getByTestId('command-save')
  await expect(save).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
  await save.click()
  await savedFood(page, 819)
  await expect(detail(page)).toHaveCount(0)
  await expect(grocery(page)).toContainText('Meals')
  await expect(grocery(page)).toContainText('From age 62')
  await expect(save).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('invalid item details stop plan save and let the reader fix the field in place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await editFood(page, '0')
  await detail(page).press('Control+s')
  await expect(detail(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(detail(page)).toBeFocused()
  await expect(page.getByTestId('command-save')).toBeVisible()
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ draft: { retirementAge: 61 }, storedPlan: { retirementAge: 60 } })
  await detail(page).fill('812')
  await detail(page).press('Control+s')
  await savedFood(page, 812, 61)
  await expect(detail(page)).toHaveCount(0)
})

test('switching plans offers one decision for edits still in an item, including cancel and save', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await editFood(page, '854')
  const trigger = page.getByTestId('plan-menu-trigger')
  const chooseOriginal = async () => {
    await openPlanMenu(page)
    await page.getByTestId('plan-menu-option-plan-base').click()
  }
  await chooseOriginal()
  const guard = page.getByTestId('plan-switch-guard')
  await expect(guard).toBeVisible()
  await expect(guard).toHaveAccessibleName('Save your changes?')
  await expect(guard).toContainText('This includes the item you’re editing.')
  for (const control of await guard.getByRole('button').all()) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
  await page.keyboard.press('Escape')
  await expect(detail(page)).toHaveValue('854')
  await chooseOriginal()
  await guard.getByTestId('plan-switch-save').click()
  await expect(trigger).toHaveText('Base plan')
  await savedFood(page, 1200)
  await openPlanMenu(page)
  await page.getByRole('menuitemradio', { name: /Base plan 2/ }).click()
  await expect(trigger).toHaveText('Base plan 2')
  await savedFood(page, 854)
})

test('duplicating an unfinished item includes it in the new plan and preserves the original', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await editFood(page, '819')
  await duplicateActivePlan(page)
  await savedFood(page, 819)
  await openPlanMenu(page)
  await page.getByTestId('plan-menu-option-plan-base').click()
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan')
  await savedFood(page, 1200)
})

test('a switch can be discarded or stopped by validation without saving incorrect data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await editFood(page, '0')
  await page.getByTestId('section-link-result').click()
  const switchBack = async () => {
    await openPlanMenu(page)
    await page.getByTestId('plan-menu-option-plan-base').click()
    await expect(page.getByTestId('plan-switch-guard')).toBeVisible()
  }
  await switchBack()
  await page.getByTestId('plan-switch-save').click()
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan 2')
  await expect(page.getByTestId('plan-switch-guard')).toHaveCount(0)
  await expect(detail(page)).toBeFocused()
  await expect(detail(page)).toBeInViewport({ ratio: 1 })
  await expect(detail(page)).toHaveAttribute('aria-invalid', 'true')
  await detail(page).fill('821')
  await switchBack()
  await page.getByTestId('plan-switch-discard').click()
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan')
  await openPlanMenu(page)
  await page.getByRole('menuitemradio', { name: /Base plan 2/ }).click()
  await savedFood(page, 1200)
  await expectNoHorizontalOverflow(page)
})

test('the setup link and a reload protect local entries only while they are pending', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  const guardsReload = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  expect(await guardsReload()).toBe(false)
  await editFood(page, '853')
  expect(await guardsReload()).toBe(true)
  const setup = page.getByTestId('setup-link')
  await setup.click()
  const dialog = page.getByRole('dialog', { name: 'Apply this item?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(detail(page)).toHaveValue('853')
  await setup.click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/setup$/)
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      draft: {
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 853 })]),
      },
    })
  expect(await guardsReload()).toBe(false)
})

test('saving while editing two items includes both amounts in the same plan', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await editFood(page, '834')
  const pension = page.getByTestId('cashflow-row-pension-statutory')
  await pension.getByRole('button', { name: /Change amount/ }).click()
  const input = pension.getByRole('textbox')
  await input.fill('4520')
  await input.press('Control+s')
  await savedFood(page, 834)
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      storedPlan: {
        cashFlows: expect.arrayContaining([
          expect.objectContaining({ id: 'pension-statutory', amount: 4520 }),
        ]),
      },
    })
})

test('discard and Undo cover an unfinished entry and other edited fields together', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await editFood(page, '833')
  await page.getByTestId('command-discard').click()
  await savedFood(page, 1200)
  await page.getByTestId('plan-discarded-toast-undo').click()
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      draft: {
        retirementAge: 61,
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 833 })]),
      },
    })
  await expect(detail(page)).toHaveCount(0)
})

test('a single quick edit can be saved by touch without first leaving the field', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  await amountButton(page).click()
  const input = grocery(page).getByRole('textbox')
  await input.fill('735')
  await expect(page.getByTestId('bar-saved')).toHaveCount(0)
  const save = page.getByTestId('command-save')
  await expect(save).toBeInViewport({ ratio: 1 })
  await save.click()
  await savedFood(page, 735)
  await expect(amountButton(page)).toContainText('735')
  await expect(save).toHaveCount(0)
})

test('reset and Undo keep the latest edit even if the same item is still open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await editFood(page, '831')
  await page.getByTestId('plan-editor-reset').click()
  await page.getByTestId('plan-reset-confirm').click()
  await expect(detail(page)).toHaveCount(0)
  await expect(amountButton(page)).toContainText('1,200')
  await editFood(page, '912')
  await page.getByTestId('plan-reset-toast-undo').click()
  const decision = page.getByTestId('recover-draft-dialog')
  await expect(decision).toBeVisible()
  await expect(decision).toContainText('831')
  await expect(decision).toContainText('912')
  await page.keyboard.press('Escape')
  await expect(amountButton(page)).toContainText('912')
})

test('both item actions fit above the save bar on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'flows')
  await grocery(page).locator('[data-row-action=edit]').click()
  await detail(page).fill('751')
  const apply = page.getByTestId('cashflow-save-food')
  await expect(apply).toHaveText('Übernehmen')
  await expect(page.getByTestId('command-save')).toHaveText('Speichern')
  const edge = (await page.locator('.ws-bar-draft').boundingBox())!.y
  const actions = (await page.locator('.budget-actions').boundingBox())!
  expect(actions.y + actions.height).toBeLessThanOrEqual(edge)
  await expect(page.locator('.budget-kinds')).toBeInViewport({ ratio: 1 })
  await apply.click()
  await expect(page.getByTestId('bar-dirty')).toContainText('1 Änderung')
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      storedPlan: {
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 1200 })]),
      },
      draft: {
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 751 })]),
      },
    })
})

test('tapping Save with an invalid quick amount keeps the field and the other change unsaved', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await openPanel(page, 'flows')
  await amountButton(page).click()
  const input = grocery(page).getByRole('textbox')
  await input.fill('0')
  for (const id of ['command-save', 'command-save-more']) {
    const action = page.getByTestId(id)
    if (test.info().project.use.hasTouch) await action.tap()
    else await action.click()
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('0')
    await expect(page.getByTestId('command-save-menu')).toHaveCount(0)
  }
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ draft: { retirementAge: 61 }, storedPlan: { retirementAge: 60 } })
  await input.fill('741')
  const save = page.getByTestId('command-save')
  if (test.info().project.use.hasTouch) await save.tap()
  else await save.click()
  await savedFood(page, 741, 61)
})

test('a saved rule explains which changes it includes and keeps the open item intact', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await editFood(page, '736')
  const trigger = table.getByTestId('strategy-inspect-fixedReal')
  await trigger.click()
  await page.getByTestId('strategy-save-variant').click()
  const variant = page.getByTestId('scenario-plan-dialog')
  await expect(variant).toContainText('open budget item')
  await variant.getByTestId('scenario-plan-confirm').click()
  await expect(page.getByTestId('strategy-inspector')).toHaveCount(0)
  await expect(detail(page)).toHaveValue('736')
  await expect(trigger).toBeFocused()
  await savedFood(page, 1200)
  const copy = await page.evaluate(
    () => JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans[1].params
  )
  expect(copy).toMatchObject({
    withdrawalStrategy: 'fixedReal',
    cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 1200 })]),
  })
})

test('an open budget item follows a spending cut and Undo without losing its other fields', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openSection(page, 'levers')
  const rows = await waitForLeversMeasured(page)
  await grocery(page).locator('[data-row-action=edit]').click()
  await expect(detail(page)).toHaveValue('1,200')
  const apply = rows.locator('[data-lever="lowerSpending"]').getByTestId('stress-lever-apply')
  await apply.click()
  await expect(detail(page)).toHaveValue('1,080')
  await page.getByTestId('lever-applied-toast-undo').click()
  await expect(detail(page)).toHaveValue('1,200')
  await waitForLeversMeasured(page)
  await apply.click()
  await page.locator('#cashflow-name-food').fill('Meals')
  await page.getByTestId('cashflow-save-food').click()
  expect((await readPersistedState(page))?.working?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', name: 'Meals', amount: 1080 })
  )
})

test('spending cuts validate a pending item first and Undo keeps the newly entered amount', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openSection(page, 'levers')
  const rows = await waitForLeversMeasured(page)
  const apply = rows.locator('[data-lever="lowerSpending"]').getByTestId('stress-lever-apply')
  const prompt = page.getByTestId('spending-pending')
  const initial = await readPersistedState(page)
  await editFood(page, '0')
  await apply.click()
  await expect(prompt).toHaveCount(0)
  await expect(detail(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(detail(page)).toBeFocused()
  expect(await readPersistedState(page)).toEqual(initial)
  await detail(page).fill('900')
  await apply.click()
  await expect(prompt).toContainText('Groceries')
  await expect(prompt).toContainText('€900 → €810')
  await expect(prompt).toContainText('Monthly')
  await prompt.getByRole('button', { name: 'Keep editing' }).click()
  await expect(prompt).toHaveCount(0)
  await expect(detail(page)).toHaveValue('900')
  expect(await readPersistedState(page)).toEqual(initial)
  await apply.click()
  await prompt.getByRole('button', { name: 'Apply both' }).click()
  const undo = page.getByTestId('lever-applied-toast-undo')
  await expect(undo).toBeVisible()
  await expect(detail(page)).toHaveCount(0)
  expect((await readPersistedState(page))?.working?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', amount: 810 })
  )
  await undo.click()
  const state = await readPersistedState(page)
  expect(state?.working?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', amount: 900 })
  )
  expect(state?.storedPlan).toEqual(initial?.storedPlan)
  await expectNoHorizontalOverflow(page)
})

test('a spending action preserves an invalid quick amount and uses a valid one just once', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openSection(page, 'levers')
  const rows = await waitForLeversMeasured(page)
  const lever = rows.locator('[data-lever="lowerSpending"]')
  const apply = lever.getByTestId('stress-lever-apply')
  const save = lever.getByTestId('stress-lever-save')
  const initial = await readPersistedState(page)
  await amountButton(page).click()
  const editor = grocery(page).getByRole('textbox')
  await editor.fill('0')
  for (const button of [apply, save]) {
    if (test.info().project.use.hasTouch) await button.tap()
    else await button.click()
    await expect(editor).toHaveAttribute('aria-invalid', 'true')
    await expect(editor).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await readPersistedState(page)).toEqual(initial)
  }
  await editor.fill('840')
  if (test.info().project.use.hasTouch) await apply.tap()
  else await apply.click()
  await expect(page.getByTestId('lever-applied-toast')).toBeVisible()
  expect((await readPersistedState(page))?.working?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', amount: 756 })
  )
  await page.getByTestId('lever-applied-toast-undo').click()
  await expect(amountButton(page)).toContainText('840')
})

test('spending actions return to a folded invalid item and allow Escape without committing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await editFood(page, '0')
  await openSection(page, 'levers')
  const rows = await waitForLeversMeasured(page)
  const apply = rows.locator('[data-lever="lowerSpending"]').getByTestId('stress-lever-apply')
  const prompt = page.getByTestId('spending-pending')
  const initial = await readPersistedState(page)
  await apply.click()
  await expect(prompt).toHaveCount(0)
  await expect(detail(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(detail(page)).toBeFocused()
  await expect(detail(page)).toBeInViewport()
  await detail(page).fill('995')
  await waitForLeversMeasured(page)
  await apply.click()
  await expect(prompt).toBeInViewport({ ratio: 0.99 })
  await expect(prompt).toContainText('€995 → €896')
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await expect(apply).toBeFocused()
  await apply.press('Enter')
  await prompt.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.locator('#cashflow-name-food')).toBeFocused()
  await expect(detail(page)).toHaveValue('995')
  expect(await readPersistedState(page)).toEqual(initial)
})

test('both spending choices remain above the fold in landscape with a long item name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'flows')
  await grocery(page).locator('[data-row-action=edit]').click()
  await page.locator('#cashflow-name-food').fill('Budget ' + 'a'.repeat(78))
  await detail(page).fill('1000')
  await openSection(page, 'levers')
  const rows = await waitForLeversMeasured(page)
  const apply = rows.locator('[data-lever="lowerSpending"]').getByTestId('stress-lever-apply')
  await apply.click()
  const prompt = page.getByTestId('spending-pending')
  await expect(prompt.getByText('1.000 € → 900 €', { exact: true })).toBeInViewport({ ratio: 0.99 })
  for (const name of ['Weiter bearbeiten', 'Beides übernehmen']) {
    const button = prompt.getByRole('button', { name })
    await expect(button).toBeInViewport({ ratio: 0.99 })
    expect(await button.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
      44
    )
  }
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await expect(apply).toBeFocused()
})
