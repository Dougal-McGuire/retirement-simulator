import type { Locator, Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  openPlanMenu,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'

const longName = 'Berlin' + 'W'.repeat(54)
const nearMatch = longName.slice(0, -1) + '2'

async function library(page: Page, count = 9, locale = 'en') {
  await gotoWorkspace(page, `/${locale}/simulation`)
  await page.evaluate(
    ({ count, name, nearMatch }) => {
      const key = 'retirement-simulator-store'
      const data = JSON.parse(localStorage.getItem(key)!)
      const base = data.state.plans[0]
      base.name = name
      delete base.nameKey
      for (let i = 2; i <= count; i++) {
        data.state.plans.push({
          ...base,
          id: 'later-' + i,
          name: i === 2 ? nearMatch : 'Savings plan ' + i,
          params: { ...base.params, retirementAge: 60 + i },
        })
      }
      localStorage.setItem(key, JSON.stringify(data))
    },
    { count, name: longName, nearMatch }
  )
  await page.reload()
  await waitForResults(page)
}

async function manage(page: Page) {
  const menu = await openPlanMenu(page)
  await menu.getByTestId('plan-menu-manage').click()
  const manager = page.getByTestId('plan-manager')
  await expect(manager.getByTestId('plan-switcher-select')).toBeFocused()
  return manager
}

async function checkFit(root: Locator) {
  await expect(root).toBeInViewport({ ratio: 0.999 })
  await expect
    .poll(() =>
      root.evaluate((box) => {
        const visible = [...box.querySelectorAll('button, input, [role=option]')].filter(
          (el) => el.clientWidth > 0
        )
        const small = visible
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return r.width < 44 || r.height < 44
          })
          .map((el) => el.getAttribute('data-testid') || el.tagName)
        const clipped = visible
          .filter((el) => el.tagName !== 'INPUT' && el.scrollWidth - el.clientWidth > 1)
          .map((el) => el.getAttribute('data-testid') || el.tagName)
        return { overflow: box.scrollWidth - box.clientWidth, small, clipped }
      })
    )
    .toEqual({ overflow: 0, small: [], clipped: [] })
}

test('the last characters distinguish similar plans on a 320 px phone, even in the switcher', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await library(page, 12, 'de')
  const menu = await openPlanMenu(page)
  const option = menu.getByTestId('plan-menu-option-later-2')
  await expect(option).toContainText(nearMatch)
  const text = option.locator('.workspace-plan-option-name')
  expect(await text.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  const managePlans = menu.getByTestId('plan-menu-manage')
  await expect(managePlans).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('End')
  await expect(managePlans).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Home')
  await expect(managePlans).toBeFocused()
  await managePlans.press('Enter')
  const manager = page.getByTestId('plan-manager')
  await expect(manager).toBeVisible()
  await expect(manager.getByTestId('plan-new')).toBeDisabled()
  await expect(manager.getByTestId('plan-duplicate')).toBeDisabled()
  await checkFit(manager)
  await expect(manager.getByTestId('plan-switcher-select')).toContainText(longName)
  await expect(manager.getByTestId('plan-row-later-2')).toContainText(nearMatch)
  await manager.getByTestId('plan-switcher-select').click()
  const dropdown = page.getByRole('listbox')
  await expect(dropdown.getByRole('option')).toHaveCount(12)
  await checkFit(dropdown)
  await page.keyboard.press('Escape')
  await expect(manager.getByTestId('plan-switcher-select')).toBeFocused()
  const last = manager.getByTestId('plan-row-select-later-12')
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 1 })
  await expect(manager.locator('[data-slot=dialog-close]')).toBeInViewport({ ratio: 1 })
  await last.click()
  await expect(manager.getByTestId('plan-switcher-select')).toBeFocused()
  await expect(manager.getByTestId('plan-switcher-select')).toBeInViewport({ ratio: 1 })
  await expect(manager.getByTestId('plan-switcher-select')).toContainText('Savings plan 12')
  expect((await readPersistedState(page))?.storedPlan?.retirementAge).toBe(72)
  await expectNoHorizontalOverflow(page)
})

test('in landscape Escape cancels only the row rename and returns focus after save and cancel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await library(page)
  const root = await manage(page)
  await checkFit(root)
  const edit = root.getByTestId('plan-row-rename-later-9')
  const input = root.getByTestId('plan-row-rename-input-later-9')
  await edit.click()
  await expect(input).toBeFocused()
  await checkFit(root)
  await input.fill('cancelled')
  await input.press('Escape')
  await expect(root).toBeVisible()
  await expect(edit).toBeFocused()
  await expect(root.getByTestId('plan-row-later-9')).toContainText('Savings plan 9')
  await edit.press('Enter')
  await input.fill('Revised')
  await input.press('Enter')
  await expect(edit).toBeFocused()
  await expect(root.getByTestId('plan-row-later-9')).toContainText('Revised')
  await expect(root.locator('[data-slot=dialog-close]')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('plan-menu-trigger')).toBeFocused()
})

test('copy and restore an inactive plan without interrupting the open draft', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await library(page, 4)
  await nudgeLever(page)
  const draft = await readPersistedState(page)
  const root = await manage(page)
  await checkFit(root)
  await expect(root.getByTestId('plan-row-later-3')).toContainText('Retire at 63')
  const copy = root.getByTestId('plan-row-duplicate-later-3')
  await copy.click()
  const prompt = page.getByRole('dialog', { name: 'Duplicate plan' })
  await expect(prompt).toContainText('Your current plan stays open')
  const input = prompt.getByRole('textbox')
  await input.fill('Later still')
  await input.press('Enter')
  await expect(copy).toBeFocused()
  await expect(root.getByTestId('plan-switcher-select')).toContainText(longName)
  await expect(root.getByTestId('plan-manager-list')).toContainText('Later still')
  await root.getByTestId('plan-row-delete-later-3').click()
  const deletion = page.getByRole('dialog', { name: 'Delete this plan?' })
  await expect(deletion).not.toContainText('unsaved')
  await page.getByTestId('plan-delete-confirm').click()
  await expect(root.getByTestId('plan-row-later-3')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByTestId('plan-deleted-toast-undo').click()
  await expect(page.getByTestId('plan-menu-trigger')).toContainText(longName)
  expect(await readPersistedState(page)).toEqual(draft)
  await expect(await openPlanMenu(page)).toContainText('Savings plan 3')
})

test('compare any saved row directly with the active draft, then return to the same plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await library(page, 4)
  await nudgeLever(page)
  const draft = await readPersistedState(page)
  const root = await manage(page)
  const action = root.getByTestId('plan-row-compare-later-3')
  await expect(action).toBeVisible()
  await expect(root.getByTestId('plan-switcher-select')).toContainText(longName)
  await expect(root.getByTestId('plan-active-details')).toContainText('Retire at 61')
  await action.click()
  await expect(root).toHaveCount(0)
  await expect(page).toHaveURL(/#compare$/)
  await expect(page.locator('#compare-title')).toBeFocused()
  const results = page.getByTestId('compare-plan-result')
  await expect(results).toHaveCount(2, { timeout: 30000 })
  await expect(results.first()).toContainText(longName)
  await expect(results.last()).toContainText('Savings plan 3')
  await page.getByTestId('compare-exit').click()
  await expect(page.getByTestId('plan-menu-trigger')).toBeFocused()
  expect(await readPersistedState(page)).toEqual(draft)
  await expectNoHorizontalOverflow(page)
})

test('reverting from Manage plans can be undone after closing the dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  const draft = await readPersistedState(page)
  const root = await manage(page)
  await expect(root.getByTestId('plan-save-draft')).toHaveAccessibleName('Save to plan')
  await expect(root.getByTestId('plan-revert-draft')).toHaveAccessibleName('Revert')
  await root.getByTestId('plan-revert-draft').click()
  await expect(root.getByTestId('plan-dirty-actions')).toHaveCount(0)
  await expect(root.getByTestId('plan-switcher-select')).toBeFocused()
  expect((await readPersistedState(page))?.draft).toBeNull()
  await page.keyboard.press('Escape')
  const undo = page.getByTestId('plan-discarded-toast-undo')
  await expect(undo).toBeVisible()
  await undo.click()
  expect(await readPersistedState(page)).toEqual(draft)
})

test('a switch from a later row protects edits and puts the chosen plan in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await library(page)
  await nudgeLever(page)
  const choice = page.getByTestId('plan-row-select-later-9')
  const root = await manage(page)
  await choice.click()
  const guard = page.getByTestId('plan-switch-guard')
  await expect(guard).toContainText('Savings plan 9')
  await page.setViewportSize({ width: 568, height: 320 })
  await checkFit(guard)
  await expect(guard.getByRole('button', { name: 'Stay here' })).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() => guard.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 320, height: 740 })
  await page.keyboard.press('Escape')
  await expect(choice).toBeFocused()
  await expect(choice).toBeInViewport({ ratio: 1 })
  await choice.click()
  await page.getByTestId('plan-switch-save').click()
  const select = root.getByTestId('plan-switcher-select')
  await expect(select).toBeFocused()
  await expect(select).toBeInViewport({ ratio: 1 })
  await expect(select).toContainText('Savings plan 9')
  await checkFit(root)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Savings plan 9')
  await expectNoHorizontalOverflow(page)
})

test('Undo stays on screen and keyboard reachable after deleting an inactive plan in the manager', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await library(page, 4)
  await nudgeLever(page)
  const root = await manage(page)
  await root.getByTestId('plan-row-delete-later-2').click()
  await page.getByTestId('plan-delete-confirm').click()
  const undo = root.getByTestId('plan-deleted-toast-undo')
  await expect(undo).toBeInViewport({ ratio: 1 })
  // A positioned toast starts transparent until the page stack has measured it.
  // An inline notice is already in flow and must be painted on first display.
  await expect(root.locator('.ui-undo-notice')).toHaveCSS('opacity', '1')
  await undo.focus()
  await expect(undo).toBeFocused()
  await undo.press('Enter')
  await expect(root.getByTestId('plan-manager-list')).toContainText(nearMatch)
  const confirmation = root.locator('.dialog-notices')
  await expect(confirmation).toContainText(nearMatch)
  const height = await confirmation.evaluate((el) => el.scrollHeight)
  expect(height).toBeGreaterThan(0)
  expect(height).toBeLessThanOrEqual(90)
  await expect(root.getByTestId('plan-switcher-select')).toContainText(longName)
  await expect(undo).toHaveCount(0)
  await expect(root.getByTestId('plan-switcher-select')).toBeFocused()
  await checkFit(root)
  await page.setViewportSize({ width: 568, height: 320 })
  await root.getByTestId('plan-row-compare-later-3').click()
  await expect(page.locator('#compare-title')).toBeFocused()
  await expect(page.locator('[data-rht-toaster] .ui-dialog-notice')).toHaveCount(0)
  await page.getByTestId('compare-exit').click()
  await expect(page.getByTestId('plan-menu-trigger')).toBeFocused()
})

test('Ctrl+Z runs the visible manager action only outside text fields and nested prompts', async ({
  page,
}) => {
  await library(page, 4)
  const root = await manage(page)
  const remove = (number: number) => root.getByTestId(`plan-row-delete-later-${number}`)
  await remove(4).click()
  await page.getByTestId('plan-delete-confirm').click()
  const undo = root.getByTestId('plan-deleted-toast-undo')
  await expect(undo).toBeVisible()
  await root.getByTestId('plan-row-rename-later-3').click()
  const name = root.getByTestId('plan-row-rename-input-later-3')
  await expect(name).toBeFocused()
  await page.keyboard.type('New name')
  await page.keyboard.press('Control+z')
  await expect(undo).toBeVisible()
  await page.keyboard.press('Escape')

  await remove(2).click()
  await expect(page.getByTestId('plan-delete-confirm')).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(undo).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(remove(2)).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(undo).toHaveCount(0)
  await expect(root.getByTestId('plan-manager-list')).toContainText('Savings plan 4')
  await expect(remove(2)).toBeFocused()
})
