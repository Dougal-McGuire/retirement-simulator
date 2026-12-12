import type { Locator, Page } from '@playwright/test'
import {
  duplicateActivePlan,
  expect,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  openPlanMenu,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'

const longName = 'Berlin' + 'W'.repeat(54)
const title = (page: Page) => page.getByTestId('plan-menu-trigger')
const undo = (page: Page) => page.getByTestId('plan-deleted-toast-undo')
async function choose(page: Page, action: string) {
  await openPlanMenu(page)
  await page.getByTestId(`plan-menu-${action}`).click()
}
async function checkDialog(dialog: Locator) {
  await expect(dialog).toBeInViewport({ ratio: 0.999 })
  await expect
    .poll(() =>
      dialog.evaluate((root) => {
        const tooSmall = [...root.querySelectorAll('button,input')].filter(
          (el) =>
            el.clientWidth &&
            (el.getBoundingClientRect().width < 44 || el.getBoundingClientRect().height < 44)
        )
        return {
          x: Math.max(0, root.scrollWidth - root.clientWidth),
          small: tooSmall.map((el) => el.getAttribute('data-testid') || el.tagName),
        }
      })
    )
    .toEqual({ x: 0, small: [] })
}
async function rename(page: Page) {
  await choose(page, 'rename')
  await page.getByTestId('plan-inline-rename-input').fill(longName)
  await page.getByTestId('plan-inline-rename-input').press('Enter')
  await expect(title(page)).toContainText(longName)
}
async function deleteActivePlan(page: Page) {
  await choose(page, 'delete')
  await page.getByTestId('plan-delete-confirm').click()
  await expect(undo(page)).toBeVisible()
  await expect(title(page)).toContainText('Base plan')
}

test('a long plan name leaves the copy and delete actions inside phone landscape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  await rename(page)
  await choose(page, 'duplicate')
  const dialog = page.getByRole('dialog')
  await checkDialog(dialog)
  const input = page.locator('#plan-menu-duplicate-name')
  await expect(input).toHaveValue(longName.slice(0, 58) + ' 2')
  await expect(input).toBeFocused()
  await expect
    .poll(() => input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]))
    .toEqual([0, 60])
  await input.press('Enter')
  await expect(title(page)).toContainText(longName.slice(0, 58) + ' 2')
  await choose(page, 'delete')
  await checkDialog(dialog)
  await expect(dialog).toContainText(/Undo/)
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(title(page)).toBeFocused()
  await choose(page, 'delete')
  await page.getByTestId('plan-delete-confirm').click()
  const notice = page.getByTestId('plan-deleted-toast')
  await expect(notice).toBeVisible()
  await expect(notice).toContainText(longName.slice(0, 58) + ' 2')
  await expect.poll(() => notice.evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(48)
  await page.setViewportSize({ width: 320, height: 740 })
  await expect.poll(() => notice.evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(48)
  await expect(undo(page)).toBeInViewport({ ratio: 1 })
  await undo(page).click()
  await expect(title(page)).toContainText(longName.slice(0, 58) + ' 2')
})

test('normal names and the long source both fit when duplicating on a narrow phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  await rename(page)
  await choose(page, 'duplicate')
  const dialog = page.getByRole('dialog')
  await checkDialog(dialog)
  await expect(dialog).toContainText(longName)
  const input = dialog.getByRole('textbox')
  expect(
    await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  ).toBeGreaterThanOrEqual(16)
  await input.fill(' ')
  await expect(dialog.getByRole('button', { name: 'Plan duplizieren' })).toBeDisabled()
  await input.fill('Kurz')
  await input.press('Enter')
  await expect(title(page)).toContainText('Kurz')
  await choose(page, 'new')
  await checkDialog(dialog)
  await dialog.locator('[data-slot=dialog-close]').click()
  await expect(title(page)).toBeFocused()
})

test('undoing deletion restores saved values and the separate draft including item changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await nudgeLever(page)
  await openPanel(page, 'flows')
  await page.getByTestId('cashflow-row-food').getByRole('switch').click()
  const before = await readPersistedState(page)
  await choose(page, 'delete')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(/2 unsaved changes/)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect(await readPersistedState(page)).toEqual(before)
  await deleteActivePlan(page)
  await undo(page).click()
  await expect(title(page)).toContainText('Base plan 2')
  await expect(page.getByTestId('bar-dirty')).toContainText('2 changes')
  expect(await readPersistedState(page)).toEqual(before)
  await page.reload()
  await waitForResults(page)
  expect(await readPersistedState(page)).toEqual(before)
})

test('when both plans have a draft, cancelling keeps Undo and saving preserves both versions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await nudgeLever(page)
  const original = await readPersistedState(page)
  await deleteActivePlan(page)
  await nudgeLever(page, 'ArrowLeft')
  await undo(page).click()
  const dialog = page.getByTestId('restore-plan-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Base plan 2')
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(undo(page)).toBeVisible()
  expect((await readPersistedState(page))?.draft?.retirementAge).toBe(59)
  await undo(page).click()
  await dialog.getByTestId('restore-plan-confirm').click()
  await expect(title(page)).toContainText('Base plan 2')
  expect(await readPersistedState(page)).toEqual(original)
  const menu = await openPlanMenu(page)
  await menu.getByTestId('plan-menu-option-plan-base').click()
  await page.getByTestId('plan-switch-discard').click()
  await expect(title(page)).toHaveText('Base plan')
  expect((await readPersistedState(page))?.storedPlan?.retirementAge).toBe(59)
})

test('Undo waits for an invalid open bill to be corrected before saving the other plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await nudgeLever(page)
  await deleteActivePlan(page)
  await openPanel(page, 'flows')
  await page
    .getByTestId('cashflow-row-food')
    .getByRole('button', { name: /^Edit:/ })
    .click()
  const input = page.locator('#cashflow-amount-food')
  await input.fill('0')
  await undo(page).click()
  const restore = page.getByTestId('restore-plan-confirm')
  await restore.click()
  await expect(title(page)).toContainText('Base plan')
  await expect(input).toBeFocused()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await input.fill('816')
  await undo(page).click()
  await restore.click()
  await expect(title(page)).toContainText('Base plan 2')
  await expect(page.getByTestId('bar-dirty')).toContainText('1 change')
  const original = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('retirement-simulator-store')!).state
    return state.plans.find((p: { id: string }) => p.id === 'plan-base').params
  })
  expect(original.cashFlows).toContainEqual(expect.objectContaining({ id: 'food', amount: 816 }))
})
