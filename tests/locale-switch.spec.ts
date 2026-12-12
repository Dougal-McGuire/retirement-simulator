import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  groupHeader,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'

async function language(page: Page, target: 'en' | 'de', setup = false) {
  await page.getByTestId(setup ? 'setup-menu' : 'dashboard-tools').click()
  const choice = page
    .getByRole('dialog')
    .getByRole('button', { name: target === 'de' ? 'Deutsch' : 'English', exact: true })
  await expect(choice).toHaveAttribute('lang', target)
  await choice.click()
}
async function editFood(page: Page, amount = '812') {
  await page.getByTestId('cashflow-row-food').locator('[data-row-action=edit]').click()
  await page.locator('#cashflow-name-food').fill('Reisekasse')
  await page.locator('#cashflow-amount-food').fill(amount)
}

test('changing language from a phone protects a hidden item and lets the user correct it', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/en/simulation#cashflow:flows')
  await editFood(page, '0')
  await page.getByTestId('section-link-cashflow').click()
  await language(page, 'de')
  const review = page.getByRole('dialog', { name: 'Switch language?' })
  await expect(review).toBeVisible()
  await expect(review).toContainText('Reisekasse')
  await expectNoHorizontalOverflow(page)
  const apply = review.getByRole('button', { name: 'Apply and switch' })
  await expect(apply).toBeInViewport({ ratio: 1 })
  await apply.click()
  const field = page.locator('#cashflow-amount-food')
  await expect(field).toBeFocused()
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(page).toHaveURL(/\/en\/simulation/)
  await field.fill('812')
  await language(page, 'de')
  await review.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.locator('#cashflow-name-food')).toBeFocused()
  await expect(field).toHaveValue('812')
  await expect(page).toHaveURL(/\/en\/simulation/)
  await language(page, 'de')
  await apply.click()
  await expect(page).toHaveURL(/\/de\/simulation#cashflow:flows$/)
  await waitForResults(page)
  await expect(page.getByTestId('mode-edit')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('cashflow-row-food')).toContainText('Reisekasse')
  await expect(page.getByTestId('cashflow-row-food')).toContainText('812')
  await expect(page.getByTestId('bar-dirty')).toContainText('1 Änderung')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  const persisted = await readPersistedState(page)
  const withFood = (amount: number) => ({
    cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount })]),
  })
  expect(persisted?.draft).toMatchObject(withFood(812))
  expect(persisted?.storedPlan).toMatchObject(withFood(1200))
  await expectNoHorizontalOverflow(page)
})

test('discarding one unfinished item during a language change keeps the other draft edits', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation?via=example#cashflow:flows')
  await page.getByTestId('cashflow-year-select').selectOption('68')
  await page.getByTestId('editor-retirementAge-increase').click()
  await editFood(page)
  await language(page, 'en')
  const review = page.getByRole('dialog', { name: 'Sprache wechseln?' })
  await expect(review).toContainText('Reisekasse')
  await review.getByRole('button', { name: 'Verwerfen und wechseln' }).click()
  await expect(page).toHaveURL(/\/en\/simulation\?via=example#cashflow:flows$/)
  await waitForResults(page)
  await expect(groupHeader(page, 'flows')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('cashflow-row-food')).toContainText('Groceries')
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('68')
  await expect(page.getByTestId('bar-dirty')).toHaveText(/1 change/)
  expect((await readPersistedState(page))?.working).toMatchObject({ retirementAge: 61 })
  await expectNoHorizontalOverflow(page)
})

test('the setup language menu applies a named expense to the draft, leaving the budget step open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en/setup')
  const steps = page.locator('.setup-steps button')
  await steps.nth(2).click()
  await editFood(page)
  await language(page, 'de', true)
  const review = page.getByRole('dialog', { name: 'Switch language?' })
  await expect(review).toContainText('Reisekasse')
  await page.keyboard.press('Escape')
  await expect(page.locator('#cashflow-name-food')).toBeFocused()
  await expect(page.locator('#cashflow-amount-food')).toHaveValue('812')
  await language(page, 'de', true)
  await review.getByRole('button', { name: 'Apply and switch' }).click()
  await expect(page).toHaveURL(/\/de\/setup$/)
  await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step')
  const row = page.getByTestId('cashflow-row-food')
  await expect(row).toContainText('Reisekasse')
  await expect(row).toContainText('812')
  await expect(page.getByTestId('wizard-plan-context')).toHaveAttribute('data-dirty', 'true')
  await expectNoHorizontalOverflow(page)
})

test('switching languages keeps a selected year and the full link still opens Withdrawals on reload', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation?via=picker&via=analysis#withdrawal')
  await page.getByTestId('withdrawal-tab-compare').click()
  const age = page.getByTestId('strategy-compare-age')
  const history = page.getByTestId('strategy-compare-history')
  await history.click()
  await age.selectOption('75')
  await language(page, 'de')
  await expect(page).toHaveURL(/\/de\/simulation\?via=picker&via=analysis#withdrawal$/)
  await waitForResults(page)
  await expect(history).toHaveAttribute('aria-pressed', 'true')
  await expect(age).toHaveValue('75')
  await expect(page.getByTestId('strategy-series').first()).toHaveAttribute('data-age', '75', {
    timeout: 60000,
  })
  const tab = page.getByTestId('section-link-withdrawal')
  await expect(tab).toHaveAttribute('aria-current', 'location')
  await page.reload()
  await waitForResults(page)
  await expect(tab).toHaveAttribute('aria-current', 'location')
  await expectNoHorizontalOverflow(page)
})

test('the language menu keeps a plan comparison open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#compare')
  const compare = page.getByTestId('compare-view')
  await expect(compare).toBeVisible()
  await language(page, 'de')
  await expect(page).toHaveURL(/\/de\/simulation#compare$/)
  await expect(compare).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expectNoHorizontalOverflow(page)
})

test('the workspace does not fetch the setup page while the user is reading results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const requests: string[] = []
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.pathname === '/de/setup') requests.push(req.url())
  })
  await gotoWorkspace(page, '/de/simulation')
  await page.getByTestId('section-link-cashflow').click()
  await page.getByTestId('cashflow-year-select').selectOption('68')
  await page.getByTestId('section-link-result').click()
  await expect(page.getByTestId('fan-chart')).toBeInViewport()
  expect(requests).toEqual([])
  const link = page.getByTestId('result-dock').locator('a[href="/de/setup"]:visible')
  await expect(link).toBeVisible()
  await link.click()
  await expect(page).toHaveURL(/\/de\/setup$/)
  await expect(page.getByTestId('wizard-plan-context')).toBeVisible()
})

for (const path of ['setup', 'simulation']) {
  test(`all ${path} menu controls fit and are easy to tap at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto('/de/' + path)
    if (path === 'simulation') await waitForResults(page)
    const trigger = page.getByTestId(path === 'setup' ? 'setup-menu' : 'dashboard-tools')
    await trigger.click()
    const menu = page.getByRole('dialog')
    await expect(menu.getByTestId('appearance-switch')).toBeVisible()
    const sizes = () =>
      menu.evaluate((el) => ({
        clip: Math.max(
          ...[el, ...el.querySelectorAll('.workspace-settings-body')].map(
            (n) => n.scrollWidth - n.clientWidth
          )
        ),
        small: [...el.querySelectorAll('button,summary')]
          .filter((n) => {
            const r = n.getBoundingClientRect()
            return r.height > 0 && (r.height < 44 || r.width < 44)
          })
          .map((n) => n.textContent),
      }))
    expect(await sizes()).toEqual({ clip: 0, small: [] })
    const group = menu.getByRole('group', { name: 'Sprache' })
    await expect(group.getByRole('button')).toHaveText(['English', 'Deutsch'])
    await expect(group.getByRole('button', { name: 'Deutsch' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    if (path === 'simulation')
      await menu.getByTestId('keyboard-shortcuts').locator('summary').click()
    await page.setViewportSize({ width: 568, height: 320 })
    await expect.poll(sizes).toEqual({ clip: 0, small: [] })
    await expect
      .poll(() => menu.evaluate((el) => el.getBoundingClientRect().height))
      .toBeLessThanOrEqual(320)
    if (path === 'simulation') {
      const last = menu.getByTestId('app-version-info')
      await last.scrollIntoViewIfNeeded()
      await expect(last).toBeInViewport({ ratio: 1 })
      await expect(menu.locator('[data-slot=dialog-close]')).toBeInViewport({ ratio: 1 })
      await expect(menu.getByTestId('keyboard-shortcuts')).toContainText('Rückgängig')
    }
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await expectNoHorizontalOverflow(page)
  })
}

test('changing language keeps a retirement age test, including an unsubmitted change', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await page.getByTestId('withdrawal-tab-age').click()
  const planner = page.getByTestId('retirement-age-planner')
  const rows = planner.getByRole('table')
  await expect(rows).toBeVisible({ timeout: 60000 })
  const fields = planner.getByRole('spinbutton')
  await planner.getByTestId('age-goals').click()
  await fields.first().fill('4800')
  await fields.nth(1).fill('85')
  await fields.nth(3).fill('71')
  await planner.getByTestId('age-planner-include-income').click()
  await planner.getByRole('button', { name: 'Compare ages' }).click()
  await expect(rows).toBeVisible({ timeout: 60000 })
  const pick = planner.getByTestId('age-selection')
  await pick.selectOption('68')
  const rate = planner.getByTestId('age-inspected').getByTestId('age-success')
  const before = await rate.innerText()
  await language(page, 'de')
  await expect(page).toHaveURL(/\/de\/simulation#withdrawal$/)
  await expect(fields.first()).toHaveValue('4800')
  await expect(fields.nth(1)).toHaveValue('85')
  await expect(fields.nth(3)).toHaveValue('71')
  await expect(planner.getByTestId('age-planner-include-income')).toHaveAttribute(
    'aria-checked',
    'false'
  )
  await expect(pick).toHaveValue('68')
  await expect(rate).toHaveText(before.replace('.', ',').replace('%', ' %'))
  await planner.getByTestId('age-goals').click()
  await fields.first().fill('4890')
  await expect(rows).toHaveCount(0)
  await language(page, 'en')
  await expect(page).toHaveURL(/\/en\/simulation#withdrawal$/)
  await expect(fields.first()).toHaveValue('4890')
  await expect(planner.getByRole('status')).toContainText('changed')
  await expect(rows).toHaveCount(0)
  await fields.first().fill('4800')
  await expect(rows).toBeVisible()
  await expect(pick).toHaveValue('68')
  await expect(rate).toHaveText(before)
  await expectNoHorizontalOverflow(page)
  expect((await readPersistedState(page))?.draft).toBeNull()
})
