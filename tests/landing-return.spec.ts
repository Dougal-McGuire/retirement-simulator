import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

async function landing(page: Page, lang: string) {
  await page.goto(`/${lang}`)
  await expect(page.getByTestId('landing-demo')).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  const open = page.getByTestId('landing-cta-launch')
  const guide = page.locator('.lp-ctas a').first()
  await expect(open).toHaveAttribute('href', `/${lang}/simulation`)
  await expect(guide).toHaveAttribute('href', `/${lang}/setup`)
  return { open, guide }
}

test('returning to a draft opens the right plan immediately and keeps guided input available', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  await page.getByTestId('mode-edit').tap()
  await page.getByTestId('editor-retirementAge-increase').tap()
  await expect.poll(async () => (await readPersistedState(page))?.draft?.retirementAge).toBe(61)
  const before = await readPersistedState(page)
  const { open, guide } = await landing(page, 'de')
  await expect(open).toHaveAccessibleName(/Entwurf/)
  await expect(guide).toHaveAccessibleName(/Eingaben prüfen/)
  await expect(page.getByTestId('landing-sample')).toContainText('Beispiel mit 5.000 Verläufen.')
  await expectNoHorizontalOverflow(page)
  await expect(open).toBeInViewport({ ratio: 1 })
  expect(await readPersistedState(page)).toEqual(before)
  await open.tap()
  await waitForResults(page)
  expect(await readPersistedState(page)).toEqual(before)
})

test('continuing the setup names the actual step and restores its draft in the new language', async ({
  page,
}) => {
  test.slow()
  const { steps } = await setup(page, 'de', 390, 844)
  await page.getByTestId('retirementAge-increase').tap()
  await steps.nth(2).tap()
  await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step')
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem('retirement-setup-progress') || '{}').currentStep
      )
    )
    .toBe(2)
  const before = await readPersistedState(page)
  await page.setViewportSize({ width: 371, height: 812 })
  const { open, guide } = await landing(page, 'en')
  await expect(open).toHaveAccessibleName(/draft/i)
  const name = page.locator('.lp-name span')
  expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  const targets = await page
    .locator('.lp-actions :is(a,button):visible')
    .evaluateAll((nodes) =>
      nodes.map((el) => el.getBoundingClientRect()).map((r) => Math.min(r.width, r.height))
    )
  expect(Math.min(...targets)).toBeGreaterThanOrEqual(44)
  await expect(guide).toHaveAccessibleName(/Continue at step 3 of 4/i)
  expect(await readPersistedState(page)).toEqual(before)
  await guide.press('Enter')
  await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('wizard-plan-context')).toHaveAttribute('data-dirty', 'true')
  await steps.first().tap()
  await expect(page.locator('#retirementAge-input')).toHaveValue('61')
  expect(await readPersistedState(page)).toEqual(before)
})

test('a saved plan is recognisable without revealing its name, and a different plan’s step stays private', async ({
  page,
}) => {
  test.slow()
  const { steps } = await setup(page, 'en', 1194, 834)
  await page.getByTestId('retirementAge-increase').tap()
  await steps.last().tap()
  await page.locator('.theme-wizard-actions button').last().tap()
  await page.locator('#wizard-plan-name').fill('Household private 875')
  await page.getByTestId('wizard-finish-continue').tap()
  await waitForResults(page)
  const before = await readPersistedState(page)
  expect(before?.draft).toBeNull()
  expect(before?.storedPlan?.retirementAge).toBe(61)
  await page.evaluate(() =>
    localStorage.setItem(
      'retirement-setup-progress',
      JSON.stringify({ planId: 'another-plan', currentStep: 3 })
    )
  )
  const { open, guide } = await landing(page, 'en')
  await expect(open).toHaveAccessibleName(/Open my plan/)
  await expect(guide).toHaveAccessibleName(/Review my inputs/)
  await expect(page.getByTestId('landing-sample')).toContainText('Example with 5,000 paths.')
  await expect(page.locator('body')).not.toContainText('Household private 875')
  expect(await readPersistedState(page)).toEqual(before)
  await guide.tap()
  await expect(steps.first()).toHaveAttribute('aria-current', 'step')
  await expect(page.locator('#retirementAge-input')).toHaveValue('61')
})
