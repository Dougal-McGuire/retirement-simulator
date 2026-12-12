import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  duplicateActivePlan,
  openPlanMenu,
  readPersistedState,
  test,
} from './helpers/workspace'

async function discardLaterRetirement(page: Page) {
  await gotoWorkspace(page)
  const retirement = await nudgeLever(page)
  await expect(retirement).toHaveAttribute('aria-valuenow', '61')
  await page.getByTestId('command-discard').click()
  await expect(retirement).toHaveAttribute('aria-valuenow', '60')
  await expect(page.getByTestId('plan-discarded-toast-undo')).toBeVisible()
  return retirement
}

test('Undo restores an independent edit without rolling back a later change', async ({ page }) => {
  const retirement = await discardLaterRetirement(page)
  const horizon = page.locator('#editor-endAge')
  await horizon.fill('96')
  await horizon.blur()
  await expect(horizon).toHaveValue('96')
  await page.getByTestId('plan-discarded-toast-undo').click()
  await expect(retirement).toHaveAttribute('aria-valuenow', '61')
  await expect(horizon).toHaveValue('96')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      draft: { retirementAge: 61, endAge: 96 },
      storedPlan: { retirementAge: 60, endAge: 90 },
    })
})

test('Undo asks before replacing a newer value, even after saving it', async ({ page }) => {
  const retirement = await discardLaterRetirement(page)
  await retirement.press('ArrowLeft')
  await expect(retirement).toHaveAttribute('aria-valuenow', '59')
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  const dialog = page.getByTestId('recover-draft-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Retirement start')
  await expect(dialog.getByRole('radio', { name: /59/ })).toBeChecked()
  await dialog.getByRole('radio', { name: /61/ }).check()
  await dialog.getByTestId('recover-apply').click()
  await expect(dialog).toHaveCount(0)
  await expect(retirement).toHaveAttribute('aria-valuenow', '61')
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      draft: { retirementAge: 61 },
      storedPlan: { retirementAge: 59 },
    })
})

test('Cancelling a conflict on a narrow phone preserves all edits and lets you try again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const retirement = await discardLaterRetirement(page)
  await retirement.press('ArrowLeft')
  await page.getByTestId('plan-discarded-toast-undo').click()
  const dialog = page.getByTestId('recover-draft-dialog')
  await expect(dialog).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await dialog.getByRole('radio', { name: /61/ }).check()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(retirement).toHaveAttribute('aria-valuenow', '59')
  const undo = page.getByTestId('plan-discarded-toast-undo')
  await expect(undo).toBeFocused()
  await undo.press('Enter')
  await expect(dialog.getByRole('radio', { name: /59/ })).toBeChecked()
  await dialog.getByTestId('recover-apply').click()
  await expect(dialog).toHaveCount(0)
  await expect(retirement).toHaveAttribute('aria-valuenow', '59')
  await expect(undo).toHaveCount(0)
})

test('Undo can keep a newer price while recovering the rest of the draft', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const retirement = await nudgeLever(page)
  await openPanel(page, 'flows')
  const food = page.getByTestId('cashflow-row-food')
  const price = food.getByRole('button', { name: /Change amount/ })
  const setPrice = async (amount: string) => {
    await price.click()
    const field = food.getByRole('textbox')
    await field.fill(amount)
    await field.press('Enter')
    await expect(price).toContainText(amount)
  }
  await setPrice('719')
  await page.getByTestId('command-discard').click()
  await expect(retirement).toHaveAttribute('aria-valuenow', '60')
  await setPrice('479')
  await page.getByTestId('plan-discarded-toast-undo').click()
  const dialog = page.getByTestId('recover-draft-dialog')
  await expect(dialog.getByRole('group', { name: 'Groceries' })).toBeVisible()
  await expect(dialog.getByRole('radio', { name: /479/ })).toBeChecked()
  await expect(dialog.getByRole('radio', { name: /719/ })).not.toBeChecked()
  await expect(dialog).toContainText('Retirement start 60 → 61')
  await page.keyboard.press('ControlOrMeta+s')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(dialog).toBeVisible()
  await dialog.getByTestId('recover-apply').click()
  await expect(price).toContainText('479')
  await expect(retirement).toHaveAttribute('aria-valuenow', '61')
  const state = await readPersistedState(page)
  expect(state?.storedPlan?.cashFlows).not.toContainEqual(
    expect.objectContaining({ id: 'food', amount: 479 })
  )
  expect(state?.draft?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', amount: 479 })
  )
})

test('reset Undo leaves the workspace with the plan that was reset', async ({ page }) => {
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await nudgeLever(page)
  await page.getByTestId('plan-editor-reset').click()
  await page.getByTestId('plan-reset-confirm').click()
  const toast = page.getByTestId('plan-reset-toast')
  await expect(toast).toBeVisible()
  const menu = await openPlanMenu(page)
  await menu.getByRole('menuitemradio', { name: /^Base plan(?! 2)/ }).click()
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan')
  await expect(toast).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ working: { retirementAge: 60 }, draft: null })
})

test('the Undo notice leaves room to adjust retirement on a 320px screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const slider = await nudgeLever(page)
  await page.getByTestId('command-discard').click()
  await expect(slider).toHaveAttribute('aria-valuenow', '60')
  await slider.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuenow', '59')
  const notice = page.getByTestId('plan-discarded-toast')
  await expect(notice).toBeVisible()
  const undo = notice.getByTestId('plan-discarded-toast-undo')
  await expect(undo).toBeInViewport()
  await expect
    .poll(() =>
      slider.evaluate((node) => {
        const rect = node.getBoundingClientRect()
        return node.contains(
          document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        )
      })
    )
    .toBe(true)
  await expectNoHorizontalOverflow(page)
  await undo.click()
  await expect(page.getByTestId('recover-draft-dialog')).toBeVisible()
})
