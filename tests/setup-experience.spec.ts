import type { Page } from '@playwright/test'
import { test, expect, gotoWorkspace, openPanel } from './helpers/workspace'

async function openSetup(page: Page, width = 1366, height = 890) {
  await page.setViewportSize({ width, height })
  await page.goto('/en/setup')
  const preview = page.getByTestId('wizard-live-result')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/, { timeout: 30000 })
  return preview
}

test('a refused age stays on screen and the preview explains why it paused', async ({ page }) => {
  const preview = await openSetup(page)
  const age = page.locator('#currentAge')
  await age.fill('12')
  await age.blur()
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await next.click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('12')
  await expect(preview).toContainText('Check your inputs')
  await expect(preview).toHaveAttribute('data-success-rate', '')
  await age.fill('66')
  await age.blur()
  await next.click()
  await expect(page.getByTestId('wizard-timeline-issues')).toBeInViewport()
  await expect(page.locator('#setup-step-heading')).toHaveText('Personal Information')
  await page.getByRole('button', { name: 'Retire one year later' }).click()
  await expect(page.locator('#retirementAge [role=slider]')).toHaveAttribute('aria-valuenow', '67')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/, { timeout: 30000 })
  await next.click()
  await expect(page.locator('#setup-step-heading')).toHaveText('Assets & Income')
  await page.locator('#annualSavingsGrowthRate').fill('201')
  await page.locator('#annualSavingsGrowthRate').blur()
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Market/ })
    .click()
  await expect(page.locator('#annualSavingsGrowthRate')).toBeFocused()
})

test('the wide setup table lets you edit an amount directly in its own column', async ({
  page,
}) => {
  const preview = await openSetup(page)
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Income & spending/ })
    .click()
  const food = page.getByTestId('cashflow-row-food')
  const amount = food.getByRole('button', { name: /Change amount/ })
  await expect(amount).toBeVisible()
  await amount.click()
  const field = food.getByRole('textbox')
  await expect(field).toBeFocused()
  await field.fill('1450')
  await field.press('Enter')
  await expect(amount).toHaveText(/1,450/)
  await expect(amount).toBeFocused()
  await expect(page.getByTestId('wizard-plan-context')).toHaveAttribute('data-dirty', 'true')
  await expect(preview).toBeInViewport()
})

test('phone setup keeps the steps, live figures and form controls within reach', async ({
  page,
}) => {
  test.setTimeout(90000)
  const preview = await openSetup(page, 390, 844)
  const list = page.getByRole('list', { name: 'Setup steps' })
  const heading = page.locator('#setup-step-heading')
  await expect(list).toBeInViewport({ ratio: 1 })
  await expect(list.getByRole('button')).toHaveCount(4)
  const next = page.getByRole('button', { name: 'Next', exact: true })
  const timing = page.getByTestId('wizard-timeline-chip')
  await expect(timing).toBeInViewport({ ratio: 1 })
  const bar = (await next.boundingBox())!
  const end = (await timing.boundingBox())!
  expect(end.y + end.height).toBeLessThan(bar.y)
  await preview.getByRole('button', { name: 'Show chart' }).click()
  const plot = preview.getByRole('slider', { name: 'Assets by age' })
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await preview.getByRole('button', { name: 'Hide chart' }).click()
  await expect(page.getByTestId('wizard-plan-context')).not.toHaveAttribute('data-dirty', 'true')
  await page.getByRole('button', { name: 'Retire one year later' }).click()
  await expect(page.locator('#retirementAge [role=slider]')).toHaveAttribute('aria-valuenow', '61')
  await list.getByRole('button', { name: /Income & spending/ }).click()
  await expect(heading).toBeFocused()
  await expect(heading).toHaveText('Income & spending')
  await expect(page.getByTestId('cashflow-add-open')).toBeInViewport()
  const food = page.getByTestId('cashflow-row-food')
  await food.getByRole('button', { name: /Change amount/ }).click()
  const edit = food.getByRole('textbox')
  await edit.fill('840')
  await edit.press('Enter')
  await expect(food.getByRole('button', { name: /Change amount/ })).toContainText('840')
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  )
  await expect(preview).toBeInViewport({ ratio: 1 })
  await next.click()
  await expect(heading).toHaveText('Market Assumptions')
  await expect(heading).toBeFocused()
  await expect(list).toBeInViewport({ ratio: 1 })
  await expect(page.getByTestId('averageInflation-decrease')).toBeVisible()
  await page.getByTestId('averageInflation-decrease').click()
  await expect(page.locator('#averageInflation [role=slider]')).toHaveAttribute(
    'aria-valuenow',
    '2.4'
  )
  await page.setViewportSize({ width: 320, height: 740 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320)
  await page.getByRole('button', { name: 'Complete Setup' }).click()
  await page.locator('#wizard-plan-name').fill('My first plan')
  await page.getByTestId('wizard-finish-continue').click()
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('My first plan')
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/, {
    timeout: 30000,
  })
  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans[0].params
  )
  expect(stored.retirementAge).toBe(61)
  expect(stored.cashFlows.find((flow: { id: string }) => flow.id === 'food').amount).toBe(840)
})

test('the setup preview stays beside the form and reports its own sample and euro basis', async ({
  page,
}) => {
  const preview = await openSetup(page, 1194, 834)
  const heading = page.locator('#setup-step-heading')
  await expect(preview).toContainText(/300 (paths|runs)/)
  await expect(preview).toContainText(/today.s €/i)
  await expect(preview.getByTestId('wizard-assets-chart')).toBeInViewport({ ratio: 1 })
  const box = (await heading.boundingBox())!
  expect((await preview.boundingBox())!.x).toBeGreaterThan(box.x + box.width)
  await page.getByRole('button', { name: /Income & spending/ }).click()
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  )
  await expect(preview).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeInViewport({ ratio: 1 })
})

test('historical setup reports actual start years and keeps unused simulation controls inert', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await expect(page.getByTestId('market-model-historical-notice')).toBeVisible()
  const preview = await openSetup(page)
  await expect(preview).toContainText(/\d+ start years/)
  await expect(preview.getByTestId('setup-preview-size')).toHaveCount(0)
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Market/ })
    .click()
  await expect(page.getByTestId('setup-historical')).toBeVisible()
  for (const id of ['averageROI', 'averageInflation', 'simulationRuns']) {
    await expect(page.locator(`#${id} [role=slider]`)).toHaveAttribute('data-disabled', '')
    await expect(page.getByTestId(id + '-increase')).toBeDisabled()
  }
})

test('setup resumes the visited step and distinguishes finished steps from shortcuts', async ({
  page,
}) => {
  await openSetup(page)
  const steps = page.getByRole('list', { name: 'Setup steps' })
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  const market = steps.getByRole('button', { name: /Market/ })
  await market.click()
  await expect(page.locator('#setup-step-heading')).toHaveText('Market Assumptions')
  await page.reload()
  await expect(market).toHaveAttribute('aria-current', 'step')
  await expect(steps.getByRole('button', { name: /Personal Information.*Completed/ })).toBeVisible()
  await expect(steps.getByRole('button', { name: /Assets & Income.*Not started/ })).toBeVisible()
})

test('setup refuses fractional years without moving the other age fields', async ({ page }) => {
  await openSetup(page, 390, 844)
  const horizon = page.locator('#endAge')
  const pension = page.locator('#legalRetirementAge')
  const before = await pension.boundingBox()
  await horizon.fill('89.5')
  await horizon.blur()
  await expect(horizon).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByTestId('endAge-validation-message')).toContainText('whole')
  expect((await pension.boundingBox())!.x).toBe(before!.x)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(horizon).toBeFocused()
  await expect(horizon).toHaveValue('89.5')
})

test('add and edit a one-time income on a narrow phone, keeping out-of-range ages visible', async ({
  page,
}) => {
  await openSetup(page, 320, 740)
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  const basis = page
    .getByText(/Opening cost basis:/, { exact: false })
    .filter({ visible: true })
    .first()
  await expect(basis).toBeVisible()
  expect((await basis.boundingBox())!.y).toBeGreaterThanOrEqual(
    await page
      .locator('#initialUnrealizedGain')
      .evaluate((input) => input.getBoundingClientRect().bottom)
  )
  const add = page.getByRole('button', { name: 'Add income', exact: true })
  await add.click()
  const dialog = page.getByRole('dialog', { name: 'Add income' })
  await expect(dialog).toBeVisible()
  const name = dialog.getByLabel('Name', { exact: true })
  await expect(name).toBeFocused()
  await name.fill('A rather long name for a one-time payment')
  const age = dialog.getByLabel('Booking age', { exact: true })
  await age.fill('102')
  await dialog.getByLabel('Amount (€)', { exact: true }).fill('12000')
  await dialog.getByRole('button', { name: 'Add income' }).click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('102')
  await expect(dialog).toContainText('between 55 and 90')
  await age.fill('60')
  await dialog.getByRole('button', { name: 'Add income' }).click()
  const row = page.locator('[data-testid^="one-time-income-row-"]').first()
  await expect(row).toContainText('12,000')
  await expect(row).toContainText('60')
  await expect(add).toBeFocused()
  await row.getByRole('button', { name: /Edit income/ }).click()
  const edit = page.getByRole('dialog', { name: 'Edit income' })
  await edit.getByRole('textbox', { name: /Amount/ }).fill('21500')
  await edit.getByRole('button', { name: /Save changes/ }).click()
  await expect(row).toContainText('21,500')
  await expect(row.getByRole('button', { name: /Edit income/ })).toBeFocused()
  const remove = row.getByRole('button', { name: /Remove income/ })
  await remove.click()
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  await expect(row).toContainText('21,500')
  await remove.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove income' }).click()
  await expect(row).toHaveCount(0)
  await expect(page.locator('html').evaluate((el) => el.scrollWidth)).resolves.toBeLessThanOrEqual(
    320
  )
})

test('the phone preview opens from the bottom of a long step and returns to the same entry', async ({
  page,
}) => {
  const preview = await openSetup(page, 390, 844)
  const list = page.getByRole('list', { name: 'Setup steps' })
  await list.getByRole('button', { name: /Income & spending/ }).click()
  await expect(page.locator('#setup-step-heading')).toBeFocused()
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  )
  const y = await page.evaluate(() => window.scrollY)
  expect(y).toBeGreaterThan(300)
  await preview.getByRole('button', { name: 'Show chart' }).click()
  const chart = preview.getByTestId('wizard-assets-chart')
  await expect(chart).toBeInViewport({ ratio: 1 })
  await preview.getByRole('button', { name: 'Hide chart' }).click()
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - y))
    .toBeLessThan(3)
  await preview.getByRole('button', { name: 'Show chart' }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.locator('#setup-step-heading')).toHaveText('Market Assumptions')
  await expect(chart).toBeHidden()
  await expect(page.locator('#setup-step-heading')).toBeInViewport({ ratio: 1 })
})

test('finish handles a long plan name on a phone and returns focus after Escape', async ({
  page,
}) => {
  const preview = await openSetup(page, 320, 740)
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Market/ })
    .click()
  const finish = page.getByRole('button', { name: 'Complete Setup' })
  await finish.click()
  const name = 'Plan'.repeat(15)
  await page.locator('#wizard-plan-name').fill(name)
  await page.getByTestId('wizard-finish-continue').click()
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  await openSetup(page, 320, 740)
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: 'Retire one year later' }).click()
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Market/ })
    .click()
  await finish.click()
  const dialog = page.getByTestId('wizard-finish-dialog')
  await expect(dialog).toContainText(name)
  const update = dialog.getByTestId('wizard-finish-update')
  await expect(update).toBeInViewport({ ratio: 1 })
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(finish).toBeFocused()
})

test('discarding the setup draft asks first and cancelling keeps all changes', async ({ page }) => {
  test.setTimeout(90000)
  await openSetup(page, 390, 844)
  const steps = page.getByRole('list', { name: 'Setup steps' })
  const complete = page.getByRole('button', { name: 'Complete Setup' })
  await steps.getByRole('button', { name: /Market/ }).click()
  await complete.click()
  await page.locator('#wizard-plan-name').fill('Earlier retirement')
  await page.getByTestId('wizard-finish-continue').click()
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  await openSetup(page, 390, 844)
  await page.getByRole('button', { name: 'Retire one year earlier' }).click()
  await steps.getByRole('button', { name: /Market/ }).click()
  await complete.click()
  const discard = page.getByTestId('wizard-finish-discard')
  await discard.click()
  const confirmation = page.getByRole('dialog', { name: 'Discard changes?' })
  await expect(confirmation).toBeVisible()
  await expect(confirmation).toContainText('Earlier retirement')
  await page.keyboard.press('Escape')
  await expect(discard).toBeFocused()
  await page.keyboard.press('Escape')
  await steps.getByRole('button', { name: /Personal Information/ }).click()
  await expect(page.locator('#retirementAge [role=slider]')).toHaveAttribute('aria-valuenow', '59')
  await steps.getByRole('button', { name: /Market/ }).click()
  await complete.click()
  await discard.click()
  await confirmation.getByRole('button', { name: 'Discard changes', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  await expect(page.getByTestId('bar-saved')).toHaveCount(1)
})

test('setup keeps the draft open when the library is full', async ({ page }) => {
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const store = JSON.parse(localStorage.getItem(key)!)
    for (let i = 2; i <= 12; i++)
      store.state.plans.push({
        ...store.state.plans[0],
        id: 'copy-' + i,
        name: 'Copy ' + i,
        nameKey: undefined,
      })
    localStorage.setItem(key, JSON.stringify(store))
  })
  await openSetup(page, 390, 844)
  await page.getByRole('button', { name: 'Retire one year earlier' }).click()
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Market/ })
    .click()
  await page.getByRole('button', { name: 'Complete Setup' }).click()
  await expect(page.getByTestId('wizard-finish-new')).toBeDisabled()
  await expect(page.getByTestId('wizard-finish-dialog')).toContainText('12')
  await expect(page.getByTestId('wizard-finish-update')).toBeEnabled()
})

test('saving setup as a new plan preserves the original and the timing of legacy one-offs', async ({
  page,
}) => {
  test.setTimeout(90000)
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const store = JSON.parse(localStorage.getItem(key)!)
    const plan = store.state.plans[0]
    plan.name = 'Original plan'
    delete plan.nameKey
    plan.params.oneOffIncomeTiming = 'yearEnd'
    localStorage.setItem(key, JSON.stringify(store))
  })
  await openSetup(page)
  await expect(page.getByTestId('wizard-plan-context')).toContainText('Original plan')
  await page.getByRole('button', { name: 'Retire one year later' }).click()
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Market/ })
    .click()
  await page.getByRole('button', { name: 'Complete Setup' }).click()
  await page.getByTestId('wizard-finish-new').click()
  const name = page.locator('#wizard-new-plan-name')
  await name.fill('One year later')
  await name.press('Enter')
  await expect(page).toHaveURL(/\/en\/simulation$/, { timeout: 30000 })
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('One year later')
  const stored = await page.evaluate(() => {
    const { plans } = JSON.parse(localStorage.getItem('retirement-simulator-store')!).state
    return { plans, progress: localStorage.getItem('retirement-setup-progress') }
  })
  expect(stored.plans).toHaveLength(2)
  expect(stored.plans[0]).toMatchObject({
    name: 'Original plan',
    params: { retirementAge: 60, oneOffIncomeTiming: 'yearEnd' },
  })
  expect(stored.plans[1]).toMatchObject({
    name: 'One year later',
    params: { retirementAge: 61, oneOffIncomeTiming: 'yearEnd' },
  })
  expect(stored.progress).toBeNull()
})
