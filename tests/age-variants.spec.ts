import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  test,
} from './helpers/workspace'

async function openPlanner(page: Page) {
  await page.getByTestId('withdrawal-tab-age').click()
  const planner = page.getByTestId('retirement-age-planner')
  const rows = planner.getByRole('table')
  await expect(rows).toBeVisible({ timeout: 60000 })
  const save = planner.getByTestId('age-save-variant')
  const dialog = page.getByTestId('scenario-plan-dialog')
  const name = dialog.getByRole('textbox')
  const changes = dialog.getByTestId('scenario-plan-changes').getByRole('listitem')
  const pick = planner.getByTestId('age-selection')
  const confirm = dialog.getByTestId('scenario-plan-confirm')
  return { planner, rows, save, dialog, name, changes, pick, confirm }
}

const plans = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans)

test('saving another retirement age includes the draft and keeps it open through comparison', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await openPanel(page, 'person')
  const end = page.locator('#editor-endAge')
  await end.fill('96')
  await end.blur()
  const { planner, save, name, pick, changes, dialog, confirm } = await openPlanner(page)
  const before = await readPersistedState(page)
  expect(before?.draft).toMatchObject({ endAge: 96, retirementAge: 60 })
  await pick.selectOption('64')
  await expect(save).toBeVisible()
  await save.click()
  await expect(name).toHaveValue('Ruhestand mit 64')
  await expect(changes).toHaveCount(2)
  await expect(changes.filter({ hasText: '64' })).toHaveCount(1)
  await expect(changes.filter({ hasText: '96' })).toHaveCount(1)
  await name.press('Escape')
  await expect(save).toBeFocused()
  await expect(pick).toHaveValue('64')
  expect(await plans(page)).toHaveLength(1)
  await save.click()
  await name.fill('Basisplan')
  await expect(dialog.getByTestId('plan-name-preview')).toContainText('Basisplan (2)')
  await confirm.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('plan-created-toast')).toContainText('Basisplan (2)')
  expect(await readPersistedState(page)).toEqual(before)
  const stored = await plans(page)
  expect(stored).toHaveLength(2)
  expect(stored[1].params).toEqual({ ...before!.working, retirementAge: 64 })
  await expect(planner.getByTestId('age-planned')).toContainText('60')
  await page.getByTestId('plan-created-toast-compare').click()
  await expect(page.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 60000 })
  await page.getByTestId('compare-exit').click()
  await expect(save).toBeFocused()
  await expect(pick).toHaveValue('64')
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('the trial amount, end age, income and probability stay separate from a saved plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const { planner, rows, save, name, pick, changes, dialog, confirm } = await openPlanner(page)
  const before = await readPersistedState(page)
  await planner.getByTestId('age-goals').click()
  const inputs = planner.getByRole('spinbutton')
  await inputs.nth(0).fill('4800')
  await inputs.nth(1).fill('84')
  await inputs.nth(2).fill('96')
  await inputs.nth(3).fill('69')
  await planner.getByTestId('age-planner-include-income').click()
  await expect(rows).toHaveCount(0)
  await planner.getByRole('button', { name: 'Compare ages' }).click()
  await expect(rows).toBeVisible({ timeout: 60000 })
  await pick.selectOption('62')
  await save.click()
  await expect(name).toHaveValue('Retire at 62')
  await expect(changes).toHaveCount(1)
  await expect(dialog).toContainText('test settings')
  await expectNoHorizontalOverflow(page)
  await confirm.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('plan-created-toast')).toContainText('Retire at 62')
  const stored = await plans(page)
  expect(stored[1].params).toEqual({ ...stored[0].params, retirementAge: 62 })
  expect(await readPersistedState(page)).toEqual(before)
  await expect(inputs.nth(0)).toHaveValue('4800')
  await expect(planner.getByTestId('age-planner-include-income')).toHaveAttribute(
    'aria-checked',
    'false'
  )
  await expect(pick).toHaveValue('62')
  await page.getByTestId('plan-created-toast-switch').click()
  await expect(page.getByTestId('plan-menu-trigger')).toContainText('Retire at 62')
  await expect(planner.getByTestId('age-planned')).toContainText('62', { timeout: 60000 })
  await expect(inputs.nth(0)).toHaveValue('5241.67')
  await expect(planner.getByTestId('age-planner-include-income')).toHaveAttribute(
    'aria-checked',
    'true'
  )
  await expectNoHorizontalOverflow(page)
})

test('unusable ages are for comparison only and the current age has no duplicate action', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { save, name, pick, dialog, confirm } = await openPlanner(page)
  for (const a of ['55', '90', '60']) {
    await pick.selectOption(a)
    await expect(save).toHaveCount(0)
  }
  await pick.selectOption('61')
  await save.click()
  await expect(name).toHaveValue('Ruhestand mit 61')
  await expect(confirm).toBeInViewport({ ratio: 0.99 })
  await expectNoHorizontalOverflow(page)
  await name.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(save).toBeFocused()
  expect(await plans(page)).toHaveLength(1)
})

test('a full library explains the plan limit and still allows applying the inspected age', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    const source = data.state.plans[0]
    for (let i = 2; i <= 12; i++)
      data.state.plans.push({
        ...source,
        id: 'variant-' + i,
        name: 'Version ' + i,
        nameKey: undefined,
      })
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/)
  const { planner, save, pick } = await openPlanner(page)
  await pick.selectOption('61')
  await expect(save).toBeDisabled()
  await expect(planner).toContainText('Plan limit reached (12)')
  await planner.getByTestId('age-use-selection').click()
  await expect(planner.getByTestId('age-current')).toContainText('61')
  await page.getByTestId('age-applied-undo').click()
  await expect(planner.getByTestId('age-current')).toContainText('60')
  expect(await plans(page)).toHaveLength(12)
  await expectNoHorizontalOverflow(page)
})

test('a historical age preview and its saved variant use the plan’s market model', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await expect(page.getByTestId('market-model-historical-notice')).toContainText('125 start years')
  const { planner, save, pick, confirm, changes } = await openPlanner(page)
  const before = await readPersistedState(page)
  await pick.selectOption('67')
  await expect(planner.getByTestId('age-inspected')).toContainText('of 125')
  await expect(planner.getByTestId('age-planned')).toContainText('of 125')
  await expect(planner.getByRole('combobox', { name: 'Calculation' })).toHaveCount(0)
  await expect(planner).toContainText('125 historical start years')
  await save.click()
  await expect(changes).toHaveCount(2)
  await confirm.click()
  await expect(page.getByTestId('plan-created-toast')).toBeVisible()
  expect((await plans(page))[1].params).toEqual({
    ...before!.working,
    retirementAge: 67,
    marketModel: 'historical',
  })
  expect(await readPersistedState(page)).toEqual(before)
})
