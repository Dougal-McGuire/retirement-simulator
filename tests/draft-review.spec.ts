import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  readPersistedState,
  test,
} from './helpers/workspace'

const grocery = (page: Page) => page.getByTestId('cashflow-row-food')
const amount = (page: Page) => grocery(page).getByRole('button', { name: /Change amount/ })
async function changeGroceries(page: Page) {
  await openPanel(page, 'flows')
  await amount(page).click()
  const input = grocery(page).getByRole('textbox')
  await input.fill('736')
  await input.press('Enter')
  await expect(amount(page)).toContainText('736')
}

test('revisiting an amount reveals the item even when a filter hides it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await changeGroceries(page)
  await page.getByTestId('cashflow-filter-pension').click()
  await expect(grocery(page)).toHaveCount(0)
  const jump = page.getByTestId('change-row').getByTestId('change-jump')
  await jump.click()
  await expect(amount(page)).toBeFocused()
  await expect(amount(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByTestId('cashflow-filter-all')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('cashflow-filter-expense').click()
  await jump.click()
  await expect(amount(page)).toBeFocused()
  await expect(page.getByTestId('cashflow-filter-expense')).toHaveAttribute('aria-pressed', 'true')
})

test('the change count opens a review, and a selection can be taken back in one undoable step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const slider = await nudgeLever(page)
  const end = page.locator('#editor-endAge')
  await end.fill('96')
  await end.blur()
  await changeGroceries(page)
  await grocery(page).getByRole('switch').click()
  const trigger = page.getByTestId('bar-dirty')
  await expect(trigger).toContainText('4 changes')
  await trigger.click()
  const dialog = page.getByTestId('draft-review')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Base plan')
  const row = (id: string) => dialog.locator(`[data-review="${id}"]`)
  const age = row('field:retirementAge'),
    food = row('flow:food:terms')
  await expect(age).toContainText('60')
  await expect(age).toContainText('61')
  await expect(food).toContainText('€1,200/mo')
  await expect(food).toContainText('€736/mo')
  const apply = dialog.getByTestId('review-restore')
  await expect(apply).toBeDisabled()
  await age.getByRole('checkbox').check()
  await food.getByRole('checkbox').check()
  await expect(apply).toContainText('2')
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ draft: { retirementAge: 61, endAge: 96 } })
  await apply.click()
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await expect(trigger).toContainText('2 changes')
  await expect(slider).toHaveAttribute('aria-valuenow', '60')
  await expect(end).toHaveValue('96')
  await expect(amount(page)).toContainText('1,200')
  await expect(grocery(page).getByRole('switch')).not.toBeChecked()
  await page.getByTestId('review-restored-toast-undo').click()
  await expect(trigger).toContainText('4 changes')
  await expect(slider).toHaveAttribute('aria-valuenow', '61')
  await expect(amount(page)).toContainText('736')
  await expect(grocery(page).getByRole('switch')).not.toBeChecked()
  await expectNoHorizontalOverflow(page)
})

test('mobile review can be dismissed, opened again and used without leaving the selected section', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await nudgeLever(page)
  const trigger = page.getByTestId('bar-dirty')
  await trigger.click()
  const dialog = page.getByTestId('draft-review')
  await expect(dialog).toContainText('Ruhestart')
  await expect(dialog).toContainText('Gespeichert')
  await expect(dialog).toContainText('Entwurf')
  await expectNoHorizontalOverflow(page)
  const checkbox = dialog.locator('[data-review="field:retirementAge"]').getByRole('checkbox')
  await checkbox.check()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(page.getByTestId('command-save')).toBeVisible()
  await trigger.press('Enter')
  await expect(checkbox).not.toBeChecked()
  await checkbox.check()
  const takeBack = dialog.getByTestId('review-restore')
  await expect(takeBack).toBeInViewport({ ratio: 1 })
  await takeBack.click()
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toHaveCount(0)
  await expect(page.getByTestId('plan-menu-trigger')).toBeFocused()
  await expect(page.getByTestId('section-link-withdrawal')).toHaveAttribute(
    'aria-current',
    'location'
  )
  await page.keyboard.press('Control+z')
  await expect(trigger).toContainText('1 Änderung')
  await expectNoHorizontalOverflow(page)
})

test('reviewing a pending expense keeps the editor safe and shows exactly which terms changed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await openPanel(page, 'flows')
  await grocery(page)
    .getByRole('button', { name: /^Edit:/ })
    .click()
  const name = page.locator('#cashflow-name-food')
  await name.fill('Weekend groceries')
  await page.locator('#cashflow-amount-food').fill('410')
  await page.locator('#cashflow-start-food').fill('65')
  const trigger = page.getByTestId('bar-dirty')
  await trigger.click()
  const confirm = page.getByRole('dialog', { name: 'Apply this item?' })
  await confirm.getByRole('button', { name: 'Keep editing' }).click()
  await expect(name).toHaveValue('Weekend groceries')
  await trigger.click()
  await confirm.getByRole('button', { name: 'Save', exact: true }).click()
  const dialog = page.getByTestId('draft-review')
  const row = dialog.locator('[data-review="flow:food:terms"]')
  await expect(row).toContainText('Weekend groceries')
  await expect(row).toContainText('€410/mo')
  await expect(row).toContainText('From age 65')
  await expect(row).toContainText('Whole plan')
  await row.getByTestId('review-jump').click()
  await expect(grocery(page).getByRole('button', { name: /Edit: Weekend groceries/ })).toBeFocused()
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test('reviewing just one of two dependent ages warns before it could break the projection', async ({
  page,
}) => {
  await gotoWorkspace(page)
  const retirement = await nudgeLever(page)
  const today = page.locator('#editor-currentAge')
  await today.fill('60')
  await today.blur()
  await page.getByTestId('bar-dirty').click()
  const dialog = page.getByTestId('draft-review')
  const selectAll = dialog.getByRole('checkbox', { name: 'Select all' })
  const start = dialog.locator('[data-review="field:retirementAge"]').getByRole('checkbox')
  await expect(start).toHaveAccessibleDescription(/Saved 60 Draft 61/)
  await expect(selectAll).not.toBeChecked()
  await start.check()
  await expect(selectAll).toBeChecked({ indeterminate: true })
  await expect(dialog.getByRole('alert')).toContainText('later than your current age')
  const restore = dialog.getByTestId('review-restore')
  await expect(restore).toBeDisabled()
  await selectAll.click()
  await expect(restore).toBeEnabled()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await restore.click()
  await expect(retirement).toHaveAttribute('aria-valuenow', '60')
  await expect(today).toHaveValue('55')
  await expect(page.getByTestId('editor-timeline-issues')).not.toBeVisible()
})
