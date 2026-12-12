import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  test,
} from './helpers/workspace'

async function openBudget(page: Page, width = 1194, height = 834) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, '/en/simulation')
  await openPanel(page, 'flows')
  return page.getByTestId('cashflow-list')
}

async function flows(page: Page) {
  return ((await readPersistedState(page))?.working?.cashFlows ?? []) as Array<{
    id: string
    amount: number
    name: string
    startAge?: number
    endAge?: number
    inflationLinked?: boolean
  }>
}

test('a reversed period keeps the whole entry and focuses the end age', async ({ page }) => {
  const list = await openBudget(page)
  await list.getByTestId('cashflow-add-open').click()
  await list.getByTestId('cashflow-kind-pension').click()
  await list.locator('#cashflow-name-new').fill('Pension')
  await list.locator('#cashflow-amount-new').fill('700')
  const from = list.locator('#cashflow-start-new')
  const until = list.locator('#cashflow-end-new')
  await from.fill('68')
  await until.fill('66')
  const add = list.getByTestId('cashflow-add')
  await add.click()
  await expect(until).toHaveAttribute('aria-invalid', 'true')
  await expect(until).toBeFocused()
  await expect(until).toHaveAccessibleDescription(/68/)
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  const check = page.getByTestId('bar-pending-flow')
  await expect(check).toHaveAccessibleName('Check item')
  await check.click()
  await expect(until).toBeFocused()
  await expect.poll(() => readPersistedState(page)).toMatchObject({ draft: null })
  await expect(list.locator('#cashflow-amount-new')).toHaveValue('700')
  await from.fill('65.5')
  await add.click()
  await expect(from).toBeFocused()
  await expect(from).toHaveValue('65.5')
  await expect(from).toHaveAccessibleDescription(/whole/)
  await from.fill('66')
  await expect(page.getByTestId('command-save')).toBeVisible()
  await add.click()
  const row = list.locator('tr[data-testid^="cashflow-row-"]', { hasText: 'Pension' }).last()
  await expect(row.getByRole('switch')).toBeFocused()
  expect((await flows(page)).find((flow) => flow.name === 'Pension')).toMatchObject({
    amount: 700,
    startAge: 66,
    endAge: 66,
  })
})

test('checking an item leaves focus where the reader moves it after seeing the error', async ({
  page,
}) => {
  const list = await openBudget(page)
  await list.getByTestId('cashflow-row-food').locator('[data-row-action=edit]').click()
  const start = list.locator('#cashflow-start-food')
  const end = list.locator('#cashflow-end-food')
  await start.fill('68')
  await end.fill('66')
  const check = page.getByTestId('bar-pending-flow')
  await check.focus()
  // Move straight to the other end of the period when validation reveals
  // the error. A second scheduled focus would interrupt the correction.
  await end.evaluate((input) => {
    input.addEventListener(
      'focus',
      () => queueMicrotask(() => document.getElementById('cashflow-start-food')?.focus()),
      { once: true }
    )
  })
  await check.click()
  await expect(end).toHaveAttribute('aria-invalid', 'true')
  await expect(start).toBeFocused()
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  )
  await expect(start).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('5')
  await expect(start).toHaveValue('65')
  await expect(end).toHaveValue('66')
  await expect(page.getByTestId('command-save')).toBeVisible()
})

test('changing a pension amount retains its link to pension age and its indexing choice', async ({
  page,
}) => {
  const list = await openBudget(page)
  const row = list.getByTestId('cashflow-row-pension-statutory')
  const edit = row.getByRole('button', { name: /^Edit:/ })
  await edit.click()
  await list.locator('#cashflow-amount-pension-statutory').fill('4300')
  await list.getByRole('button', { name: /Advanced options/ }).click()
  await list.getByRole('checkbox').check()
  await list.getByTestId('cashflow-save-pension-statutory').click()
  const entry = (await flows(page)).find((flow) => flow.id === 'pension-statutory')
  expect(entry?.startAge).toBeUndefined()
  expect(entry).toMatchObject({ amount: 4300, inflationLinked: true })
  await expect(edit).toBeFocused()
  await openPanel(page, 'person')
  const age = page.locator('#editor-legalRetirementAge')
  await age.fill('69')
  await age.blur()
  await expect(row).toContainText('From age 69')
  await edit.click()
  await list.getByRole('button', { name: /Advanced options/ }).click()
  await expect(list.getByRole('checkbox')).toBeChecked()
})

test('an advanced setting outside its limits never gets silently replaced', async ({ page }) => {
  const list = await openBudget(page, 390, 844)
  const before = await flows(page)
  const row = list.getByTestId('cashflow-row-pension-statutory')
  await row.getByRole('button', { name: /^Edit:/ }).click()
  const advanced = list.getByRole('button', { name: 'Advanced options', exact: true })
  await advanced.click()
  const growth = list.locator('#cashflow-growth-pension-statutory')
  const taxable = list.locator('#cashflow-taxable-pension-statutory')
  await growth.fill('-51')
  await taxable.fill('115')
  await list.getByRole('button', { name: 'Hide advanced options' }).click()
  const save = list.getByTestId('cashflow-save-pension-statutory')
  await save.click()
  await expect(growth).toBeFocused()
  await expect(growth).toHaveAccessibleDescription(/50/)
  await expect(taxable).toHaveAttribute('aria-invalid', 'true')
  await growth.fill('1.5')
  await save.click()
  await expect(taxable).toBeFocused()
  await expect(taxable).toHaveAccessibleDescription(/100/)
  expect(await flows(page)).toEqual(before)
  await taxable.fill('70')
  await save.click()
  expect((await flows(page)).find((flow) => flow.id === 'pension-statutory')).toMatchObject({
    growthRate: 0.015,
    taxablePortion: 0.7,
  })
  await expectNoHorizontalOverflow(page)
})

test('one-tap edits fit their row and the basic form fits the tablet column', async ({ page }) => {
  const list = await openBudget(page)
  const row = list.getByTestId('cashflow-row-food')
  const amount = row.getByRole('button', { name: /Change amount/ })
  const box = (await row.boundingBox())!
  const target = (await amount.boundingBox())!
  expect(target.height).toBeGreaterThanOrEqual(44)
  expect(target.y).toBeGreaterThanOrEqual(box.y)
  expect(target.y + target.height).toBeLessThanOrEqual(box.y + box.height)
  const open = list.getByTestId('cashflow-add-open')
  await open.click()
  await expect(list.locator('#cashflow-name-new')).toBeFocused()
  await expect(list.getByTestId('cashflow-kind-income')).toBeInViewport({ ratio: 1 })
  await expect(list.getByTestId('cashflow-add')).toBeInViewport({ ratio: 1 })
  await list.getByRole('button', { name: 'Cancel' }).click()
  await expect(open).toBeFocused()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 740 })
    await openPanel(page, 'flows')
    const edit = row.getByRole('button', { name: /^Edit:/ })
    await edit.click()
    const name = list.locator('#cashflow-name-food')
    await expect(name).toBeFocused()
    await expect(name).toBeInViewport({ ratio: 1 })
    const save = list.getByTestId('cashflow-save-food')
    const rect = (await save.boundingBox())!
    // The phone's fixed mode switch is inside the viewport too. Make sure
    // the entire button can actually be tapped above it.
    const modes = (await page.getByTestId('mode-bar').boundingBox())!
    expect(rect.y + rect.height).toBeLessThanOrEqual(modes.y)
    await expect(list.locator('.budget-kinds')).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
    await name.press('Escape')
    await expect(edit).toBeFocused()
    await expect(edit).toBeInViewport({ ratio: 1 })
  }
})

test('no active filter can hide a pension once the filter bar disappears', async ({ page }) => {
  const list = await openBudget(page)
  await list.getByTestId('cashflow-filter-expense').click()
  const pension = list.getByTestId('cashflow-row-pension-statutory')
  await expect(pension).toHaveCount(0)
  for (let count = 0; count < 4; count++) {
    await list
      .getByRole('button', { name: /^Remove:/ })
      .first()
      .click()
    await page.getByTestId('cashflow-remove-toast-close').click()
    await expect(page.getByTestId('cashflow-remove-toast')).toHaveCount(0)
  }
  await expect(list.getByTestId('cashflow-filter')).toHaveCount(0)
  await expect(pension).toBeVisible()
  await expect(list.locator('tr[data-enabled]')).toHaveCount(5)
})

test('undoing a deletion or a template keeps later changes to other items', async ({ page }) => {
  const list = await openBudget(page, 390, 844)
  const original = await flows(page)
  const food = list.getByTestId('cashflow-row-food')
  await food.getByRole('button', { name: /^Remove:/ }).click()
  await expect(food).toHaveCount(0)
  const undo = page.getByTestId('cashflow-remove-undo')
  await expect(undo).toBeVisible()
  const health = list.getByTestId('cashflow-row-health')
  await health.getByRole('button', { name: /Change amount/ }).click()
  await health.getByRole('textbox').fill('2400')
  await health.getByRole('textbox').press('Enter')
  await undo.click()
  const expected = original.map((item) => (item.id === 'health' ? { ...item, amount: 2400 } : item))
  expect(await flows(page)).toEqual(expected)
  await list.getByTestId('cashflow-add-open').click()
  await list.getByRole('button', { name: /Care costs/ }).click()
  await expect(list.locator('input[id^="cashflow-start-flow-"]')).toBeFocused()
  await food.getByRole('switch').click()
  await page.getByTestId('cashflow-template-undo').click()
  expect(await flows(page)).toEqual(
    expected.map((item) => (item.id === 'food' ? { ...item, enabled: false } : item))
  )
})

test('leaving the budget step gives an unfinished item a chance to be saved', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en/setup')
  await expect(page.getByTestId('wizard-live-result')).toHaveAttribute('data-success-rate', /\d/, {
    timeout: 30000,
  })
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Income & spending/ })
    .click()
  const list = page.getByTestId('cashflow-list')
  await list.getByTestId('cashflow-add-open').click()
  await list.locator('#cashflow-name-new').fill('Garden')
  await list.locator('#cashflow-amount-new').fill('100')
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await next.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list.locator('#cashflow-name-new')).toHaveValue('Garden')
  await expect(list.locator('#cashflow-amount-new')).toHaveValue('100')
  await next.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add item' }).click()
  await expect(page.locator('#setup-step-heading')).toHaveText('Market Assumptions')
  expect((await flows(page)).find((flow) => flow.name === 'Garden')).toMatchObject({ amount: 100 })
})

test('a budget amount remains editable across a resize and clear of the setup navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await page.goto('/en/setup')
  await expect(page.getByTestId('wizard-live-result')).toHaveAttribute('data-success-rate', /\d/, {
    timeout: 30000,
  })
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Income & spending/ })
    .click()
  const food = page.getByTestId('cashflow-row-food')
  const price = food.getByRole('button', { name: /Change amount/ })
  await price.click()
  const field = food.getByRole('textbox')
  await field.fill('1345')
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('1,345')
  await field.press('Enter')
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await expect(price).toContainText('1,345')
  // Put the amount at the bottom edge of the usable viewport. Growing
  // the field by an error message must not put that message behind Next.
  await price.evaluate((button) => {
    const nav = document.querySelector('.theme-wizard-actions')!
    window.scrollBy({
      top: button.getBoundingClientRect().bottom - nav.getBoundingClientRect().top + 2,
      behavior: 'instant',
    })
  })
  await price.click()
  await field.fill('0')
  await field.press('Enter')
  const message = food.getByRole('alert')
  await expect(message).toBeVisible()
  await expect
    .poll(async () => {
      const hint = (await message.boundingBox())!
      return hint.y + hint.height
    })
    .toBeLessThanOrEqual((await next.boundingBox())!.y - 4)
  await field.press('Escape')
  await expect(price).toBeFocused()
  await expect(price).toContainText('1,345')
})

test('closing a section lets the user correct, save or discard the unfinished entry', async ({
  page,
}) => {
  const list = await openBudget(page)
  const header = page.getByTestId('edit-flows')
  const food = list.getByTestId('cashflow-row-food')
  const edit = food.getByRole('button', { name: /^Edit:/ })
  const amount = list.locator('#cashflow-amount-food')
  await edit.click()
  await amount.fill('0')
  await header.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(amount).toBeFocused()
  await expect(amount).toHaveAttribute('aria-invalid', 'true')
  await amount.fill('950')
  await header.click()
  await dialog.getByRole('button', { name: 'Discard' }).click()
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await header.click()
  await expect(food).toContainText('1,200')
  await edit.click()
  await amount.fill('950')
  await header.click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await header.click()
  await expect(food).toContainText('950')
})
