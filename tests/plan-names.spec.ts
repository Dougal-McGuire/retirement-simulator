import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPlanMenu,
  openSaveAsVariant,
  nudgeLever,
  duplicateActivePlan,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'

async function expectName(page: Page, input: Locator, name: string) {
  const hint = page.getByTestId('plan-name-preview')
  await expect(hint).toBeVisible()
  await expect(hint).toContainText(name)
  await expect(hint).toBeInViewport({ ratio: 0.999 })
  await expect(input).toHaveAccessibleDescription(new RegExp(name.replace(/[()]/g, '\\$&')))
  await expectNoHorizontalOverflow(page)
}
async function names(page: Page) {
  return page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('retirement-simulator-store')!)
    return data.state.plans.map((plan: { name: string }) => plan.name)
  })
}

test('show the actual available name before creating a plan and in the confirmation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  const menu = await openPlanMenu(page)
  await menu.getByRole('menuitem', { name: 'New plan' }).click()
  const input = page.locator('#plan-menu-new-name')
  await input.fill('  Base plan ')
  await expectName(page, input, 'Base plan (2)')
  await input.fill('Earlier')
  await expect(page.getByTestId('plan-name-preview')).toHaveCount(0)
  await input.fill('base PLAN')
  await expectName(page, input, 'base PLAN (2)')
  await input.press('Enter')
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('base PLAN (2)')
  await expect(page.getByText('Created “base PLAN (2)”', { exact: true })).toBeVisible()
  await expect.poll(() => names(page)).toEqual(['Base plan', 'base PLAN (2)'])
})

test('duplicating uses the German name on screen and skips occupied suffixes', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  for (const n of [2, 3]) {
    const menu = await openPlanMenu(page)
    await menu.getByTestId('plan-menu-duplicate').click()
    const input = page.locator('#plan-menu-duplicate-name')
    await input.fill('Basisplan')
    const expected = `Basisplan (${n})`
    await expectName(page, input, expected)
    await input.press('Enter')
    await expect(page.getByTestId('plan-menu-trigger')).toContainText(expected)
    await expect(page.getByText(`„${expected}“ als Kopie erstellt`, { exact: true })).toBeVisible()
  }
  await expect.poll(() => names(page)).toEqual(['Base plan', 'Basisplan (2)', 'Basisplan (3)'])
  const menu = await openPlanMenu(page)
  await expect(menu.getByRole('menuitemradio')).toHaveCount(3)
  await expect(menu.getByTestId('plan-menu-option-plan-base')).toContainText('Basisplan')
})

test('an inline rename checks other plans but leaves the current name alone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const rename = async () => {
    await (await openPlanMenu(page)).getByTestId('plan-menu-rename').click()
    return page.getByTestId('plan-inline-rename-input')
  }
  const input = await rename()
  await expect(input).toHaveValue('Base plan 2')
  await expect(input).toBeInViewport({ ratio: 1 })
  for (const name of ['save', 'cancel']) {
    const button = page.getByTestId(`plan-inline-rename-${name}`)
    await expect(button).toBeInViewport({ ratio: 1 })
    const target = await button.boundingBox()
    expect(target?.height).toBeGreaterThanOrEqual(44)
    expect(target?.width).toBeGreaterThanOrEqual(44)
  }
  await expect(page.getByTestId('plan-name-preview')).toHaveCount(0)
  await input.fill('Base plan')
  await expectName(page, input, 'Base plan (2)')
  await input.press('Escape')
  const title = page.getByTestId('plan-menu-trigger')
  await expect(title).toContainText('Base plan 2')
  await rename()
  await input.fill('Base plan')
  await input.press('Enter')
  await expect(title).toContainText('Base plan (2)')
  await expect(title).toBeFocused()
})

test('the manager shows the chosen name on a saved row in landscape without switching', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await (await openPlanMenu(page)).getByTestId('plan-menu-manage').click()
  const manager = page.getByTestId('plan-manager')
  await manager.getByTestId('plan-row-rename-plan-base').click()
  const input = manager.getByTestId('plan-row-rename-input-plan-base')
  await input.fill('Base plan 2')
  await expectName(page, input, 'Base plan 2 (2)')
  await input.press('Enter')
  await expect(manager.getByTestId('plan-row-plan-base')).toContainText('Base plan 2 (2)')
  await expect(manager.getByTestId('plan-switcher-select')).toContainText('Base plan 2')
  await expect(manager.getByTestId('plan-row-rename-plan-base')).toBeFocused()
})

test('the name shown in a variant preview, confirmation and saved plan agrees', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await nudgeLever(page)
  const draft = await readPersistedState(page)
  const dialog = await openSaveAsVariant(page)
  const input = dialog.getByRole('textbox')
  await input.fill('Basisplan')
  await expectName(page, input, 'Basisplan (2)')
  await dialog.getByTestId('save-draft-confirm').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Basisplan')
  await expect(page.getByTestId('plan-created-toast')).toContainText('Basisplan (2)')
  await expect.poll(() => names(page)).toEqual(['Base plan', 'Basisplan (2)'])
  expect((await readPersistedState(page))?.storedPlan).toEqual(draft?.storedPlan)
})

test('a 60-character conflict keeps its suffix, the name field and confirmation in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  const name = 'Plan' + 'W'.repeat(56)
  await (await openPlanMenu(page)).getByTestId('plan-menu-rename').click()
  const edit = page.getByTestId('plan-inline-rename-input')
  await edit.fill(name)
  await edit.press('Enter')
  await (await openPlanMenu(page)).getByTestId('plan-menu-duplicate').click()
  const input = page.locator('#plan-menu-duplicate-name')
  const candidate = name.slice(0, 56) + ' (2)'
  await input.fill(name)
  await expectName(page, input, candidate)
  const confirm = page.getByRole('button', { name: 'Duplicate plan' })
  await expect(confirm).toBeInViewport({ ratio: 0.999 })
  await expect(input).toBeInViewport({ ratio: 0.999 })
  await page.setViewportSize({ width: 320, height: 740 })
  await expectName(page, input, candidate)
  await expect(confirm).toBeInViewport({ ratio: 0.999 })
  await input.press('Enter')
  await expect(page.getByTestId('plan-menu-trigger')).toContainText(candidate)
  await expect.poll(() => names(page)).toEqual([name, candidate])
  await page.setViewportSize({ width: 568, height: 320 })
  await (await openPlanMenu(page)).getByTestId('plan-menu-manage').click()
  const manager = page.getByTestId('plan-manager')
  const rename = manager.getByTestId('plan-row-rename-plan-base')
  await rename.click()
  const field = manager.getByTestId('plan-row-rename-input-plan-base')
  await field.fill(candidate)
  await expectName(page, field, name.slice(0, 56) + ' (3)')
  await expect(field).toBeInViewport({ ratio: 0.999 })
  await field.press('Escape')
  await expect(rename).toBeFocused()
})

test('a later switch to German keeps the built-in plan and the new plan distinct', async ({
  page,
}) => {
  await gotoWorkspace(page)
  const menu = await openPlanMenu(page)
  await menu.getByRole('menuitem', { name: 'New plan' }).click()
  const input = page.locator('#plan-menu-new-name')
  await input.fill('Basisplan')
  await expectName(page, input, 'Basisplan (2)')
  await input.press('Enter')
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Basisplan (2)')
  await gotoWorkspace(page, '/de/simulation')
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Basisplan (2)')
  const options = (await openPlanMenu(page)).getByRole('menuitemradio')
  await expect(options).toHaveCount(2)
  await expect(options.nth(0)).toContainText('Basisplan')
  await expect(options.nth(1)).toContainText('Basisplan (2)')
})

test('setup shows the copy name before switching from the original', async ({ page }) => {
  test.setTimeout(90000)
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await page.goto('/en/setup')
  await expect(page.getByTestId('wizard-live-result')).toHaveAttribute('data-success-rate', /\d/, {
    timeout: 30000,
  })
  await page.getByRole('button', { name: 'Retire one year later' }).click()
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Market/ })
    .click()
  await page.getByRole('button', { name: 'Complete Setup' }).click()
  await page.getByTestId('wizard-finish-new').click()
  const input = page.locator('#wizard-new-plan-name')
  await input.fill('Base plan')
  await expectName(page, input, 'Base plan (2)')
  await input.press('Enter')
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Base plan (2)')
  await expect.poll(() => names(page)).toEqual(['Base plan', 'Base plan 2', 'Base plan (2)'])
})

test('duplicating leaves an immediately focused age ready for typing and otherwise returns to the menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page)
  const trigger = page.getByTestId('plan-menu-trigger')
  const age = page.locator('#editor-currentAge')
  await (await openPlanMenu(page)).getByTestId('plan-menu-duplicate').click()
  const name = page.locator('#plan-menu-duplicate-name')
  await expect(name).toBeFocused()
  // Move focus at the first opportunity, between unmount and the dialog's
  // deferred return to the menu. A second focus change would eat keystrokes.
  await name.evaluate((field) => {
    const closed = new MutationObserver(() => {
      if (field.isConnected) return
      closed.disconnect()
      const input = document.querySelector<HTMLInputElement>('#editor-currentAge')!
      input.focus()
      input.select()
    })
    closed.observe(document.body, { childList: true, subtree: true })
  })
  await name.press('Enter')
  await expect(name).toHaveCount(0)
  await expect(trigger).toContainText('Base plan 2')
  await expect(age).toBeFocused()
  await page.keyboard.type('58')
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('58')
  await age.press('Enter')
  await expect.poll(async () => (await readPersistedState(page))?.working?.currentAge).toBe(58)
  await (await openPlanMenu(page)).getByTestId('plan-menu-duplicate').click()
  await expect(name).toBeFocused()
  await name.press('Escape')
  await expect(trigger).toBeFocused()
})
