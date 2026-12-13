import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

test.use({ hasTouch: true })

async function field(page: Page, key: string, value: string) {
  const input = page.locator('#editor-' + key)
  await input.fill(value)
  await input.blur()
}
async function manyChanges(page: Page) {
  await nudgeLever(page)
  await field(page, 'endAge', '105')
  await field(page, 'legalRetirementAge', '65')
  await openPanel(page, 'savings')
  await field(page, 'currentAssets', '150000')
  await field(page, 'annualSavings', '8000')
  await openPanel(page, 'flows')
  for (const toggle of await page
    .locator('#plan-editor-expenses [data-testid^="cashflow-switch-"]')
    .all())
    await toggle.click()
  await page.getByTestId('section-link-withdrawal').click()
  const trigger = page.getByTestId('change-menu-trigger')
  await trigger.click()
  const menu = page.getByTestId('change-menu')
  await expect(menu.getByTestId('change-chip')).toHaveCount(14)
  return { trigger, menu }
}

test('a long list on a phone keeps the final change clear of Save and gives every action its own touch area', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const { menu, trigger } = await manyChanges(page)
  await expect(menu).toBeInViewport({ ratio: 0.99 })
  const save = page.getByTestId('command-save')
  const bottom = await save.evaluate(
    (e) => e.closest('[data-bottom-chrome]')!.getBoundingClientRect().top
  )
  expect(await menu.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(bottom)
  const actions = await menu.locator('button').evaluateAll((buttons) => {
    const boxes = buttons.map((b) => b.getBoundingClientRect())
    return {
      short: boxes.filter((b) => b.width < 44 || b.height < 44).length,
      clipped: buttons.filter((b) => b.scrollWidth > b.clientWidth + 1).length,
      overlap: boxes.filter((a, i) =>
        boxes
          .slice(i + 1)
          .some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
      ).length,
    }
  })
  expect(actions).toEqual({ short: 0, clipped: 0, overlap: 0 })
  const revert = menu.getByTestId('change-revert').last()
  await revert.scrollIntoViewIfNeeded()
  await expect(revert).toBeInViewport({ ratio: 0.99 })
  await revert.tap()
  await expect(trigger).toHaveAccessibleName('13 Änderungen')
  await expect(menu.getByTestId('change-revert').last()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(trigger).toHaveAccessibleName('14 Änderungen')
  await expectNoHorizontalOverflow(page)
})

test('taking back a single age cannot create an invalid timeline', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  const slider = await nudgeLever(page)
  await slider.press('ArrowRight')
  await field(page, 'currentAge', '61')
  const chip = page.getByTestId('change-row').locator('[data-change="field:retirementAge"]')
  const revert = chip.getByTestId('change-revert')
  await revert.click()
  const ui = page.getByTestId('draft-review')
  await expect(ui).toBeVisible()
  await expect(
    ui.locator('[data-review="field:retirementAge"]').getByRole('checkbox')
  ).toBeChecked()
  await expect(ui.getByRole('alert')).toContainText('later than your current age')
  await expect(ui.getByTestId('review-restore')).toBeDisabled()
  expect((await readPersistedState(page))?.working).toMatchObject({
    retirementAge: 62,
    currentAge: 61,
  })
  await page.keyboard.press('Escape')
  await expect(revert).toBeFocused()
  await revert.press('Enter')
  await ui.getByTestId('review-all').click()
  await ui.getByTestId('review-restore').click()
  await expect(page.getByTestId('bar-dirty')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('bar-dirty')).toContainText('2 changes')
})

test('in the dock, open the full preview and return to the same section and trigger', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await field(page, 'endAge', '96')
  await page.getByTestId('section-link-withdrawal').click()
  const trigger = page.getByTestId('change-menu-trigger')
  await trigger.click()
  const menu = page.getByTestId('change-menu')
  const show = menu.getByRole('button', { name: 'Review 2 changes' })
  await expect(show).toBeVisible()
  await show.click()
  await expect(menu).toBeHidden()
  const ui = page.getByTestId('draft-review')
  await expect(ui).toBeVisible()
  await ui.locator('[data-review="field:endAge"]').getByRole('checkbox').check()
  await expect(ui.getByTestId('review-after')).toHaveAttribute('data-end', /\d+/)
  await ui.getByTestId('review-restore').click()
  await expect(trigger).toHaveAccessibleName('1 change')
  await expect(trigger).toBeFocused()
  await expect(page).toHaveURL(/#withdrawal$/)
  await expect(page.locator('#withdrawal')).toBeInViewport()
})

test('taking back a change from the head is undoable without overwriting subsequent edits', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  const revert = page.getByTestId('change-row').getByTestId('change-revert')
  await revert.press('Enter')
  await expect(page.getByTestId('plan-menu-trigger')).toBeFocused()
  await expect(page.getByTestId('bar-dirty')).toHaveCount(0)
  await field(page, 'endAge', '96')
  await page.getByTestId('review-restored-toast-undo').click()
  await expect(page.getByTestId('bar-dirty')).toContainText('2 changes')
  expect((await readPersistedState(page))?.working).toMatchObject({ retirementAge: 61, endAge: 96 })
})

test('in phone landscape even a long list keeps a visible way to review everything and reach the last row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  const { trigger, menu } = await manyChanges(page)
  const review = menu.getByRole('button', { name: 'Review 14 changes' })
  await expect(review).toBeInViewport({ ratio: 1 })
  const last = menu.getByTestId('change-revert').last()
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 0.99 })
  await expect(review).toBeInViewport({ ratio: 1 })
  const covered = await last.evaluate((el) => {
    const b = el.getBoundingClientRect()
    return !el.contains(document.elementFromPoint(b.left + b.width / 2, b.bottom - 3))
  })
  expect(covered).toBe(false)
  await review.tap()
  const modal = page.getByTestId('draft-review')
  await expect(modal).toBeVisible()
  await expect(modal.locator('[data-review]')).toHaveCount(14)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expectNoHorizontalOverflow(page)
})

test('a change shortcut cannot erase an in-progress item or take back its new amount by surprise', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  const food = page.getByTestId('cashflow-row-food')
  const amount = food.getByRole('button', { name: /Change amount/ })
  await amount.click()
  const quick = food.getByRole('textbox')
  await quick.fill('736')
  await quick.press('Enter')
  await expect(amount).toContainText('736')
  await food.getByRole('button', { name: /^Edit:/ }).click()
  const edit = page.locator('#cashflow-amount-food')
  await edit.fill('410')
  const revert = page.getByTestId('change-row').getByTestId('change-revert')
  await revert.click()
  const confirm = page.getByRole('dialog', { name: 'Apply this item?' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Keep editing' }).click()
  await expect(edit).toHaveValue('410')
  await revert.click()
  await confirm.getByRole('button', { name: 'Save', exact: true }).click()
  const review = page.getByTestId('draft-review')
  const row = review.locator('[data-review="flow:food:terms"]')
  await expect(row.getByRole('checkbox')).toBeChecked()
  await expect(row).toContainText('€410/mo')
  await page.keyboard.press('Escape')
  await expect(amount).toContainText('410')
  await expect(revert).toBeFocused()
})

test('take back checks a typed amount before opening the review and never silently reverts it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  const food = page.getByTestId('cashflow-row-food')
  const price = food.getByRole('button', { name: /Change amount/ })
  const quick = food.getByRole('textbox')
  const revert = page.getByTestId('change-row').getByTestId('change-revert')
  await price.click()
  await quick.fill('736')
  await quick.press('Enter')
  await price.click()
  await quick.fill('0')
  await revert.tap()
  await expect(quick).toHaveAttribute('aria-invalid', 'true')
  await expect(quick).toBeFocused()
  await expect(page.getByTestId('draft-review')).toHaveCount(0)
  await quick.fill('581')
  await revert.tap()
  const review = page.getByTestId('draft-review')
  const row = review.locator('[data-review="flow:food:terms"]')
  await expect(row.getByRole('checkbox')).toBeChecked()
  await expect(row).toContainText('€581/mo')
  await page.keyboard.press('Escape')
  await expect(price).toContainText('581')
})

test('Undo stays in the changes menu without covering the next target after a removal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  const { trigger, menu } = await manyChanges(page)
  const review = menu.getByTestId('change-menu-review')
  const last = menu.getByTestId('change-revert').last()
  await last.scrollIntoViewIfNeeded()
  await last.tap()
  await expect(trigger).toHaveAccessibleName('13 changes')
  await expect(last).toBeFocused()
  const clear = () =>
    last.evaluate((b) => {
      const r = b.getBoundingClientRect()
      return [r.top + 3, r.bottom - 3].every((y) =>
        b.contains(document.elementFromPoint(r.left + r.width / 2, y))
      )
    })
  await expect.poll(clear).toBe(true)
  const back = menu.getByRole('button', { name: 'Undo', exact: true })
  await expect(back).toBeInViewport({ ratio: 1 })
  await back.tap()
  await expect(trigger).toHaveAccessibleName('14 changes')
  await expect(review).toBeFocused()
  await expect(back).toHaveCount(0)
  await last.scrollIntoViewIfNeeded()
  await last.tap()
  await expect(back).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(trigger).toHaveAccessibleName('14 changes')
  await expect(menu.getByTestId('change-revert').nth(12)).toBeFocused()
  await expect(back).toHaveCount(0)
  await expect(menu).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('immediate keyboard Undo keeps the next change focused, even before the next paint', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  const { trigger, menu } = await manyChanges(page)
  const buttons = menu.getByTestId('change-revert')
  const last = buttons.last()
  await last.scrollIntoViewIfNeeded()
  // The keyboard command may arrive between a row disappearing and the browser's
  // next paint. Send it at that point, independent of the device's frame rate.
  await last.evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Expected a change button')
    const list = button.closest('ul')!
    const onRemoved = new MutationObserver(() => {
      if (button.isConnected) return
      onRemoved.disconnect()
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true })
      )
    })
    onRemoved.observe(list, { childList: true })
    button.focus()
    button.click()
  })
  await expect(trigger).toHaveAccessibleName('14 changes')
  await expect(buttons.nth(12)).toBeFocused()
  await expect(buttons).toHaveCount(14)
  await expect(menu.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0)
})
