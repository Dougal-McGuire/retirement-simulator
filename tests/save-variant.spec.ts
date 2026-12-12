import type { Locator, Page } from '@playwright/test'
import {
  expect,
  gotoWorkspace,
  openPanel,
  openPlanMenu,
  openSection,
  openSaveAsVariant,
  readPersistedState,
  test,
  waitForLeversMeasured,
} from './helpers/workspace'

const longName = 'Sommer' + 'X'.repeat(54)

async function renamePlan(page: Page) {
  await openPlanMenu(page)
  await page.getByTestId('plan-menu-rename').click()
  const input = page.locator('#plan-menu-rename-name')
  await input.fill(longName)
  await input.press('Enter')
  await expect(page.getByTestId('plan-menu-trigger')).toContainText(longName)
}

async function renameItem(page: Page, amount?: number) {
  await openPanel(page, 'flows')
  const row = page.getByTestId('cashflow-row-food')
  await row.locator('[data-row-action=edit]').click()
  await page.locator('#cashflow-name-food').fill('Reisekasse')
  if (amount) await page.locator('#cashflow-amount-food').fill(String(amount))
  await page.getByTestId('cashflow-save-food').click()
  await expect(row).toContainText('Reisekasse')
}

async function expectUsable(dialog: Locator) {
  await expect(dialog).toBeInViewport({ ratio: 0.999 })
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  expect(await dialog.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  for (const control of await dialog.locator('input,button').all()) {
    await expect(control).toBeInViewport({ ratio: 0.999 })
    // The confirmation scales in. Check the actual target once it reaches full size.
    await expect
      .poll(async () => {
        const box = await control.boundingBox()
        return box ? Math.min(box.width, box.height) : 0
      })
      .toBeGreaterThanOrEqual(44)
  }
}

test('saving a rename alone shows both item names and stores the edit only in the variant', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  const before = (await readPersistedState(page))?.storedPlan
  await renameItem(page)
  const dialog = await openSaveAsVariant(page)
  const rows = dialog.getByTestId('scenario-plan-changes').getByRole('listitem')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Groceries')
  await expect(rows).toContainText('Reisekasse')
  const name = dialog.getByRole('textbox')
  await expect(name).toBeFocused()
  await expect
    .poll(() =>
      name.evaluate((el: HTMLInputElement) =>
        el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0)
      )
    )
    .toBe('Base plan 2')
  await name.fill('Short trips')
  await name.press('Enter')
  const toast = page.getByTestId('plan-created-toast')
  await expect(toast).toContainText('Short trips')
  expect((await readPersistedState(page))?.storedPlan).toEqual(before)
  await toast.getByTestId('plan-created-toast-switch').click()
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Short trips')
  expect((await readPersistedState(page))?.storedPlan?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', name: 'Reisekasse', amount: 1200 })
  )
})

test('all twelve draft changes fit a narrow screen, even for an unbroken source name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  await renamePlan(page)
  await openPanel(page, 'person')
  await page.getByTestId('editor-retirementAge-increase').click()
  const end = page.locator('#editor-endAge')
  await end.fill('96')
  await end.blur()
  await renameItem(page, 812)
  for (const toggle of await page.getByTestId('cashflow-list').getByRole('switch').all())
    await toggle.click()
  await expect(page.getByTestId('bar-dirty')).toContainText('12 Änderungen')
  const dialog = await openSaveAsVariant(page)
  await expectUsable(dialog)
  const name = dialog.getByRole('textbox')
  await expect(name).toHaveValue(longName.slice(0, 58) + ' 2')
  const list = dialog.getByTestId('scenario-plan-changes')
  await expect(list.getByRole('listitem')).toHaveCount(12)
  await expect(list).toContainText('Reisekasse')
  await expect(list).toContainText('812')
  await expect(list).toContainText('1.200')
  const switches = list.getByRole('listitem').filter({ hasText: 'ausgeschaltet' })
  await expect(switches).toHaveCount(9)
  const last = list.getByRole('listitem').last()
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 0.99 })
  await expectUsable(dialog)
  await name.fill('Meine Variante')
  await dialog.getByTestId('save-draft-confirm').click()
  const toast = page.getByTestId('plan-created-toast')
  await expect(toast).toContainText('Meine Variante')
  await expect(page.getByTestId('plan-menu-trigger')).toBeFocused()
  await expect(toast.getByRole('button')).toHaveCount(3)
  await expectUsable(toast)
  const compare = (await toast.getByTestId('plan-created-toast-compare').boundingBox())!
  const open = (await toast.getByTestId('plan-created-toast-switch').boundingBox())!
  expect(Math.abs(open.y - compare.y)).toBeLessThan(1)
  expect((await toast.boundingBox())!.height).toBeLessThan(180)
  await toast.getByTestId('plan-created-toast-switch').click()
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Meine Variante')
  const saved = (await readPersistedState(page))?.storedPlan
  expect(saved).toMatchObject({ retirementAge: 61, endAge: 96 })
  expect(saved?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', name: 'Reisekasse', amount: 812, enabled: false })
  )
})

test('a later variant replaces the earlier shortcut without obscuring its own preview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  for (const title of ['Earlier version', 'Latest version']) {
    await page.getByTestId('editor-retirementAge-increase').click()
    await page.getByTestId('command-save-more').click()
    await expect(page.getByTestId('plan-created-toast')).toBeHidden()
    await page.getByTestId('command-save-as-new').click()
    const dialog = page.getByTestId('save-draft-dialog')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('plan-created-toast')).toBeHidden()
    await dialog.getByRole('textbox').fill(title)
    await dialog.getByTestId('save-draft-confirm').click()
    await expect(page.getByTestId('plan-created-toast')).toContainText(title)
  }
  await page.getByTestId('plan-created-toast-switch').click()
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Latest version')
  await openPlanMenu(page)
  await expect(page.getByTestId('plan-menu')).toContainText('Earlier version')
})

test('the phone save menu opens above the button, and the variant stays usable in landscape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  await renamePlan(page)
  await openPanel(page, 'person')
  await page.getByTestId('editor-retirementAge-increase').click()
  const more = page.getByTestId('command-save-more')
  await more.click()
  const menu = page.getByTestId('command-save-menu')
  await expect(menu).toBeInViewport({ ratio: 0.999 })
  const box = await menu.boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual((await more.boundingBox())!.y)
  await page.getByTestId('command-save-as-new').click()
  const dialog = page.getByTestId('save-draft-dialog')
  await expectUsable(dialog)
  await expect(dialog.getByTestId('scenario-plan-changes')).toContainText('61')
  await dialog.getByRole('textbox').fill('  ')
  await expect(dialog.getByTestId('save-draft-confirm')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await expect(page.getByTestId('bar-dirty')).toContainText('1 change')
})

test('a lever saved from a long source shows the whole change and keeps focus on cancel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await renamePlan(page)
  test.setTimeout(90000)
  await openSection(page, 'levers')
  const list = await waitForLeversMeasured(page)
  const save = list.locator('[data-lever="moreSavings"]').getByTestId('stress-lever-save')
  await save.click()
  const dialog = page.getByTestId('scenario-plan-dialog')
  await expectUsable(dialog)
  await expect(dialog).toContainText(longName)
  await expect(dialog.getByTestId('scenario-plan-changes')).toContainText(/saving/i)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(save).toBeFocused()
})

test('a spending lever shows the pending change and each bill the new plan will keep', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await page.getByTestId('editor-retirementAge-increase').click()
  await openSection(page, 'levers')
  const list = await waitForLeversMeasured(page)
  const save = list.locator('[data-lever="lowerSpending"]').getByTestId('stress-lever-save')
  await save.click()
  const dialog = page.getByTestId('scenario-plan-dialog')
  const rows = dialog.getByTestId('scenario-plan-changes').getByRole('listitem')
  await expect(rows).toHaveCount(9)
  await expect(rows.filter({ hasText: 'Groceries' })).toContainText('€1,080')
  await expect(rows.filter({ hasText: 'Retirement start' })).toContainText('61')
  const before = await readPersistedState(page)
  await dialog.getByRole('textbox').fill('Revised budget')
  await dialog.getByTestId('scenario-plan-confirm').click()
  await expect(page.getByTestId('plan-created-toast')).toContainText('Revised budget')
  expect(await readPersistedState(page)).toEqual(before)
  const copy = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('retirement-simulator-store')!).state
    return state.plans.find((plan: { name: string }) => plan.name === 'Revised budget')?.params
  })
  expect(copy.retirementAge).toBe(61)
  expect(copy.simulationRuns).toBe(before?.storedPlan?.simulationRuns)
  expect(copy.cashFlows).toContainEqual(expect.objectContaining({ id: 'food', amount: 1080 }))
})
