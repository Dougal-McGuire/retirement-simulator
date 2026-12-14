import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

async function set(field: Locator, age: number) {
  await field.fill(String(age))
  await field.blur()
}

test('show the first usable age and year without changing the saved plan or an unfinished entry', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  const age = page.locator('#editor-retirementAge-input')
  const notice = page.getByTestId('editor-timeline-issues')
  const choice = notice.getByRole('button')
  const current = page.locator('#editor-currentAge')
  const year = await page.evaluate(() => new Date().getFullYear())
  await set(current, 63)
  await expect(age).toHaveValue('60')
  await expect(age).toHaveAccessibleDescription(/64 bis 89/)
  await expect(
    page.locator('.ws-retirement-slider .ws-slider-bounds > span:first-child')
  ).toHaveText('64')
  await expect(choice).toHaveAccessibleName(`Ruhestand auf 64 setzen · ${year + 1}`)
  await age.fill('61')
  await age.press('Enter')
  await expect(page.locator('#editor-retirementAge-error')).toContainText('64')
  // The rejected text stays in the field. The accepted ages still
  // conflict, so the status must not suggest a calculation is running.
  await expect(age).toHaveValue('61')
  await expect(page.getByTestId('timeline-hold')).toBeVisible()
  await expect(page.getByTestId('plan-editor-personal-stats-stale')).toContainText(
    'zuletzt übernommenen Werte'
  )
  await expect(choice).toHaveCount(0)
  await age.press('Escape')
  await choice.tap()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('64')
  await expect(notice).toHaveCount(0)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  await expect
    .poll(async () => (await readPersistedState(page))?.draft)
    .toMatchObject({ currentAge: 63, retirementAge: 64, endAge: 90 })
  expect((await readPersistedState(page))?.storedPlan).toMatchObject({
    currentAge: 55,
    retirementAge: 60,
    endAge: 90,
  })
  await expectNoHorizontalOverflow(page)
})

test('repair the end and then the only remaining retirement year in separate taps', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = page.locator('#editor-retirementAge-input')
  const end = page.locator('#editor-endAge')
  const today = page.locator('#editor-currentAge')
  const notice = page.getByTestId('editor-timeline-issues')
  const action = notice.getByRole('button')
  const year = await page.evaluate(() => new Date().getFullYear())
  await set(today, 89)
  await expect(age).toBeDisabled()
  await expect(action).toHaveAccessibleName(`Plan to age 91 · ${year + 2}`)
  expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await action.tap()
  await expect(end).toHaveValue('91')
  await expect(age).toHaveValue('60')
  await expect(age).toBeFocused()
  await expect(page.getByTestId('success-pill')).toHaveCount(0)
  await expect(action).toHaveAccessibleName(`Set retirement to 90 · ${year + 1}`)
  await action.tap()
  await expect(age).toHaveValue('90')
  await expect(end).toBeFocused()
  await expect(end).toBeInViewport()
  await expect(notice).toHaveAttribute('data-tone', 'warn')
  await expect(action).toHaveCount(0)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  await expectNoHorizontalOverflow(page)
})

test('setup leaves a current age at the model limit for the reader to check, then accepts a date change', async ({
  page,
}) => {
  const { current, ageEnd, steps } = await setup(page, 'en', 390, 844)
  const notice = page.getByTestId('wizard-timeline-issues')
  const action = notice.getByRole('button')
  const input = page.locator('#retirementAge-input')
  await set(current, 100)
  await expect(action).toHaveAccessibleName('Check current age')
  await action.tap()
  await expect(current).toBeFocused()
  await expect(current).toBeInViewport()
  await expect(current).toHaveValue('100')
  await set(current, 55)
  await set(input, 68)
  await set(ageEnd, 65)
  await expect(action).toHaveAccessibleName(/Plan to age 69/)
  await action.press('Enter')
  await expect(ageEnd).toBeFocused()
  await expect(ageEnd).toHaveValue('69')
  await expect(input).toHaveValue('68')
  await expect(action).toHaveCount(0)
  await steps.nth(1).tap()
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  await expectNoHorizontalOverflow(page)
})

async function openOlder(page: Page, ages: { retirementAge: number; endAge: number }) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await page.evaluate((ages) => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    const s = data.state
    const plan = s.plans.find((candidate: { id: string }) => candidate.id === s.activePlanId)
    plan.params = { ...plan.params, ...ages }
    s.params = plan.params
    s.draftParams = null
    localStorage.setItem(key, JSON.stringify(data))
  }, ages)
  await page.reload()
}

test('a short plan saved by an earlier release only offers a year the end-age field accepts', async ({
  page,
}) => {
  await openOlder(page, { retirementAge: 60, endAge: 60 })
  const hold = page.getByTestId('timeline-hold')
  await expect(hold).toBeVisible()
  await expect(hold).toContainText('65')
  await hold.getByRole('button').tap()
  const end = page.locator('#editor-endAge')
  await expect(end).toHaveValue('60')
  const repair = page.getByTestId('editor-timeline-issues').getByRole('button')
  await expect(repair).toHaveAccessibleName(/Plan to age 65/)
  await repair.tap()
  await expect(end).toBeFocused()
  await expect(end).toHaveValue('65')
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  expect((await readPersistedState(page))?.storedPlan?.endAge).toBe(60)
})

test('an older plan cannot present age 100 as a calculation for retiring at 104', async ({
  page,
}) => {
  await openOlder(page, { retirementAge: 104, endAge: 110 })
  const hold = page.getByTestId('timeline-hold')
  await expect(hold).toBeVisible()
  await expect(hold).toContainText('100')
  await expect(page.getByTestId('success-pill')).toHaveCount(0)
  await hold.getByRole('button').tap()
  const age = page.locator('#editor-retirementAge-input')
  await expect(age).toHaveValue('104')
  const repair = page.getByTestId('editor-timeline-issues').getByRole('button')
  await expect(repair).toHaveAccessibleName(/Set retirement to 100/)
  await repair.tap()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('100')
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  expect((await readPersistedState(page))?.storedPlan?.retirementAge).toBe(104)
  await expectNoHorizontalOverflow(page)
})
