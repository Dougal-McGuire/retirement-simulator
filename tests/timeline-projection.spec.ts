import type { Locator, Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  enterCompare,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  showCanvas,
  test,
} from './helpers/workspace'

async function change(input: Locator, age: number) {
  await input.fill(String(age))
  await input.blur()
}

async function held(page: Page) {
  await expect(page.getByTestId('timeline-hold-dock')).toBeInViewport()
  await expect(page.getByTestId('success-pill')).toHaveCount(0)
  await expect(page.getByTestId('fan-chart')).toHaveCount(0)
  await expect(page.locator('[data-testid="run-status"][data-state="updated"]')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
}

async function current(page: Page) {
  await expect(page.getByTestId('timeline-hold-dock')).toHaveCount(0)
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
}

test('stop the result, PDF and save together until the retirement age fits again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  await change(page.locator('#editor-currentAge'), 63)
  await held(page)
  const hold = page.getByTestId('timeline-hold')
  await expect(hold).toContainText('64 bis 89')
  await expect(page.getByTestId('bar-report').getByTestId('generate-report')).toBeDisabled()
  const tabs = await page.getByTestId('section-index').boundingBox()
  const dock = await page.getByTestId('timeline-hold-dock').boundingBox()
  expect(tabs!.y).toBeGreaterThanOrEqual(dock!.y + dock!.height - 1)
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await expect(page.getByTestId('command-save-more')).toHaveCount(0)
  await page.getByRole('button', { name: 'Zeit prüfen', exact: true }).click()
  const age = page.locator('#editor-retirementAge-input')
  await expect(age).toBeFocused()
  await expect(age).toBeInViewport()
  expect((await readPersistedState(page))?.storedPlan?.currentAge).toBe(55)
  await change(age, 70)
  await current(page)
  await expect(page.getByTestId('editor-timeline-issues')).toHaveAttribute('data-tone', 'warn')
  await expect(page.getByTestId('bar-report').getByTestId('generate-report')).toBeEnabled()
  await page.getByTestId('command-save').click()
  await expect
    .poll(async () => (await readPersistedState(page))?.storedPlan?.retirementAge)
    .toBe(70)
  await expectNoHorizontalOverflow(page)
})

test('repair the horizon first on a phone when there is no selectable retirement year', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  await change(page.locator('#editor-currentAge'), 89)
  await held(page)
  const jump = page.getByTestId('timeline-hold-dock').getByRole('button')
  await expect(jump).toHaveAccessibleName(/end age/i)
  await jump.click()
  const end = page.locator('#editor-endAge')
  await expect(end).toBeFocused()
  await expect(end).toBeInViewport()
  await change(end, 91)
  await held(page)
  await showCanvas(page)
  const hold = page.getByTestId('timeline-hold')
  await expect(hold).toContainText('90')
  await hold.getByRole('button').click()
  const age = page.locator('#editor-retirementAge-input')
  await expect(age).toBeFocused()
  await expect(age).toBeInViewport()
  await change(age, 90)
  await current(page)
  await expectNoHorizontalOverflow(page)
})

test('a saved draft stays editable across reload, section links and comparison links', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  await change(page.locator('#editor-currentAge'), 100)
  await held(page)
  await expect.poll(async () => (await readPersistedState(page))?.draft?.currentAge).toBe(100)
  await page.reload()
  await held(page)
  for (const hash of ['withdrawal', 'compare']) {
    await page.goto('/en/simulation#' + hash)
    await expect(page.getByTestId('timeline-hold')).toBeVisible()
    await held(page)
    await expect(page.locator('.compare-body')).toHaveCount(0)
  }
  await page
    .getByTestId('timeline-hold')
    .getByRole('button', { name: /current age/i })
    .click()
  const currentAge = page.locator('#editor-currentAge')
  await expect(currentAge).toBeFocused()
  await expect(currentAge).toHaveValue('100')
  await page.getByTestId('command-discard').click()
  await current(page)
  expect((await readPersistedState(page))?.working?.currentAge).toBe(55)
  await expectNoHorizontalOverflow(page)
})

test('an older saved plan with impossible ages cannot contribute a misleading comparison rate', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    const base = data.state.plans[0]
    data.state.plans.push({
      ...base,
      id: 'older',
      name: 'Earlier plan',
      nameKey: undefined,
      params: { ...base.params, currentAge: 100 },
    })
    data.state.planSuccessRates = { ...data.state.planSuccessRates, older: 100 }
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await current(page)
  const view = await enterCompare(page)
  const body = view.locator('.compare-body')
  await expect(body).toHaveAttribute('data-plans', /^[12]$/)
  const issue = view.getByTestId('compare-check-ages')
  await expect(issue).toContainText('Earlier plan')
  await expect(body).toHaveAttribute('data-plans', '1')
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  await issue.getByRole('button').click()
  await held(page)
  const age = page.locator('#editor-currentAge')
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('100')
  await change(age, 55)
  await current(page)
  await expect(page.getByTestId('command-save')).toBeVisible()
  expect((await readPersistedState(page))?.storedPlan?.currentAge).toBe(100)
  await expectNoHorizontalOverflow(page)
})
