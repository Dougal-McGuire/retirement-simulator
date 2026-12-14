import type { Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  openSection,
  successRate,
  waitForResults,
  openPanel,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function savings(page: Page) {
  await openSection(page, 'levers')
  await page.getByTestId('combine-levers').tap()
  const panel = page.getByTestId('combined-impact')
  const trigger = panel.getByTestId('trial-savings')
  const dialog = page.getByTestId('trial-savings-dialog')
  const choice = panel.getByTestId('combine-moreSavings')
  const result = panel.getByTestId('combined-outcome')
  const month = dialog.locator('#trial-savings-month')
  const year = dialog.locator('#trial-savings-year')
  const accept = dialog.getByTestId('trial-savings-use')
  const ready = async () => {
    await expect(result).toHaveAttribute('data-rate', /\d/, { timeout: 45000 })
    return result.getAttribute('data-rate')
  }
  await expect(trigger).toBeVisible()
  await ready()
  return { panel, trigger, choice, dialog, month, year, accept, ready }
}

test('the exact annual proposal survives a monthly estimate and an invalid entry cannot replace it', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await page.goto('/de')
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  const { panel, trigger, dialog, month, year, accept, ready } = await savings(page)
  const before = await readPersistedState(page)
  const initial = await ready()
  await expect(trigger).toHaveAccessibleName(/Sparbetrag.*44\.000.*48\.400/)
  await trigger.click()
  await expect(year).toBeFocused()
  await expect(year).toHaveValue('48.400')
  await expect(month).toHaveValue('')
  await expect(dialog.getByRole('status')).toContainText('4.033,33')
  await month.fill('-100')
  await expect(accept).toBeDisabled()
  await expect(year).toHaveValue('')
  await expect(month).toHaveAttribute('aria-invalid', 'true')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await month.press('Escape')
  await expect(trigger).toBeFocused()
  expect(await ready()).toBe(initial)
  await trigger.press('Enter')
  await year.fill('50001')
  await expect(month).toHaveValue('')
  await expect(dialog.getByRole('status')).toContainText('4.166,75')
  await month.focus()
  await accept.click()
  await expect(trigger).toContainText('50.001')
  await expect(trigger).toHaveAccessibleName(/Sparbetrag.*50\.001/)
  const next = await ready()
  expect(next).not.toBe(initial)
  expect(await readPersistedState(page)).toEqual(before)
  await panel.getByTestId('combine-apply').click()
  const undo = page.getByTestId('combined-applied-toast-undo')
  await expect(undo).toBeVisible()
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(next)
  expect((await readPersistedState(page))?.working?.annualSavings).toBe(50001)
  await undo.click()
  await expect.poll(() => readPersistedState(page)).toEqual(before)
})

test('start saving from zero, edit by month, change the retirement age and save only the proposed plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation')
  await openPanel(page, 'savings')
  const annual = page.locator('#editor-annualSavings')
  await annual.fill('0')
  await annual.blur()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  await page.setViewportSize({ width: 320, height: 740 })
  const { trigger, dialog, panel, choice, year, month, accept, ready } = await savings(page)
  const before = await readPersistedState(page)
  await expect(choice).toBeDisabled()
  await expect(trigger).toBeEnabled()
  await trigger.tap()
  await expect(dialog).toHaveAccessibleName('Try a savings amount')
  await month.fill('1234')
  await expect(year).toHaveValue('14,808')
  await expect(accept).toBeInViewport()
  await expectNoHorizontalOverflow(page)
  await accept.tap()
  await expect(choice).toBeChecked()
  await expect(trigger).toContainText('€14,808')
  await panel.getByTestId('trial-retirement-age').selectOption('58')
  await panel.getByTestId('combine-lowerSpending').uncheck()
  await ready()
  await panel.getByTestId('combine-save').tap()
  await expect(page.getByTestId('scenario-plan-changes')).toContainText('€14,808')
  await page.locator('#scenario-plan-name').fill('Monthly savings')
  await page.getByTestId('scenario-plan-confirm').tap()
  await expect(panel).not.toBeVisible()
  expect(await readPersistedState(page)).toEqual(before)
  const proposal = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans.find(
        (p: { name: string }) => p.name === 'Monthly savings'
      ).params
  )
  expect(proposal).toMatchObject({ retirementAge: 58, annualSavings: 14808 })
})
