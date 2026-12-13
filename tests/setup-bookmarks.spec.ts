import type { Page } from '@playwright/test'
import {
  test,
  expect,
  duplicateActivePlan,
  waitForResults,
  readPersistedState,
  openPlanMenu,
} from './helpers/workspace'
import { setup } from './helpers/setup'
import { isAuthEnabled, stubSignedIn, stubSignedOut, TEST_USER } from './helpers/auth'

test.use({ hasTouch: true })

async function resume(page: Page, step: number) {
  const wizard = await setup(page, 'en', 390, 844)
  await expect(wizard.steps.first()).toBeEnabled()
  await expect(wizard.steps.nth(step - 1)).toHaveAttribute('aria-current', 'step')
  return wizard
}

async function pause(page: Page, step: number) {
  const steps = page.locator('.setup-steps button')
  await steps.nth(step - 1).tap()
  await expect(steps.nth(step - 1)).toHaveAttribute('aria-current', 'step')
  await page.getByTestId('setup-overview-link').tap()
  await waitForResults(page)
}

test('two plans keep their own setup steps, including after the other plan finishes', async ({
  page,
}) => {
  test.slow()
  const original = await resume(page, 1)
  await page.locator('.theme-wizard-actions button').last().tap()
  await expect(original.steps.first()).toHaveAttribute('data-state', 'done')
  await pause(page, 3)
  const before = await readPersistedState(page)
  await duplicateActivePlan(page)
  await resume(page, 1)
  await pause(page, 4)
  await openPlanMenu(page)
  await page.getByTestId('plan-menu-option-plan-base').tap()
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan')
  await page.goto('/en')
  const guide = page.locator('.lp-ctas a').first()
  await expect(guide).toHaveAccessibleName('Continue at step 3 of 4')
  await guide.tap()
  await expect(original.steps.nth(2)).toHaveAttribute('aria-current', 'step')
  await expect(original.steps.first()).toHaveAttribute('data-state', 'done')
  await expect(original.steps.nth(1)).toHaveAttribute('data-state', 'todo')
  expect(await readPersistedState(page)).toEqual(before)
  await original.steps.last().tap()
  await page.locator('.theme-wizard-actions button').last().tap()
  await page.getByTestId('wizard-finish-update').tap()
  await waitForResults(page)
  await openPlanMenu(page)
  await page.locator('[data-testid^="plan-menu-option-"]').filter({ hasText: 'Base plan 2' }).tap()
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan 2')
  await resume(page, 4)
})

test('setup bookmarks stay with the guest and with each signed-in workspace', async ({ page }) => {
  test.slow()
  test.skip(!(await isAuthEnabled(page)), 'Requires the Playwright server with test credentials')
  await stubSignedOut(page)
  await resume(page, 1)
  await pause(page, 3)
  await stubSignedIn(page)
  await resume(page, 1)
  await pause(page, 4)
  await stubSignedIn(page, {
    ...TEST_USER,
    id: 'second-setup-workspace',
    email: 'second@example.com',
  })
  await resume(page, 1)
  await pause(page, 2)
  await stubSignedOut(page)
  await resume(page, 3)
  await stubSignedIn(page)
  await resume(page, 4)
})

test('only bringing the guest plans copies their setup step, and signing out returns to the original', async ({
  page,
}) => {
  test.slow()
  test.skip(!(await isAuthEnabled(page)), 'Requires the Playwright server with test credentials')
  await stubSignedOut(page)
  const { steps } = await resume(page, 1)
  await page.getByTestId('retirementAge-increase').tap()
  await steps.nth(2).tap()
  await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step')
  const guest = () => page.evaluate(() => localStorage.getItem('retirement-setup-progress'))
  await expect.poll(guest).toContain('"currentStep":2')
  const before = await guest()
  await stubSignedIn(page)
  await page.goto('/en/setup')
  const prompt = page.getByRole('dialog', { name: 'Bring your existing plans into this account?' })
  await prompt.getByRole('button', { name: 'Bring my plans' }).tap()
  await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step')
  await steps.first().tap()
  await expect(page.locator('#retirementAge-input')).toHaveValue('61')
  await steps.last().tap()
  await expect(steps.last()).toHaveAttribute('aria-current', 'step')
  expect(await guest()).toBe(before)
  await stubSignedIn(page, { ...TEST_USER, id: 'other-setup-account', email: 'other@example.com' })
  await page.goto('/en/setup')
  await prompt.getByRole('button', { name: 'Start fresh' }).tap()
  await expect(steps.first()).toBeEnabled()
  await expect(steps.first()).toHaveAttribute('aria-current', 'step')
  await expect(page.locator('#retirementAge-input')).toHaveValue('60')
  await stubSignedOut(page)
  await resume(page, 3)
  expect(await guest()).toBe(before)
})
