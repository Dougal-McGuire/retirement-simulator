import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  chooseOption,
  readPersistedState,
  waitForResults,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

const field = (page: Page, key: string) => page.locator('#editor-' + key)
const value = async (page: Page, key: string) => (await readPersistedState(page))?.working?.[key]
async function target(page: Page, input: Locator) {
  const id = await input.getAttribute('id')
  const button = page.getByTestId(id + '-sign')
  await expect(button).toBeVisible()
  await expect(button).toHaveAttribute('aria-controls', id!)
  // During a setup step's translation, Chromium can round the two
  // corners independently. Measure the actual target once the step settles.
  await button.evaluate(async (node) => {
    const step = node.closest('.animate-step-in')
    if (step) await Promise.all(step.getAnimations().map((animation) => animation.finished))
  })
  const box = await button.boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(44)
  expect(box!.height).toBeGreaterThanOrEqual(44)
  return button
}
async function toggle(page: Page, input: Locator) {
  const button = await target(page, input)
  if (test.info().project.use.hasTouch) await button.tap()
  else await button.click()
  await expect(input).toBeFocused()
}
async function aligned(left: Locator, right: Locator) {
  // Opening the group can scroll the column between two separate layout
  // reads. Compare both inputs in a single frame, even while it moves.
  const pair = left.or(right)
  await expect(pair).toHaveCount(2)
  const [a, b] = await pair.evaluateAll((inputs) =>
    inputs.map((input) => input.getBoundingClientRect().top)
  )
  expect(Math.abs(a - b)).toBeLessThan(2)
}
test('German savings and tax labels wrap without pushing one field below its neighbour', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const assets = field(page, 'currentAssets')
  const gain = field(page, 'initialUnrealizedGain')
  const growth = field(page, 'annualSavingsGrowthRate')
  await aligned(assets, gain)
  await aligned(field(page, 'annualSavings'), growth)
  await gain.fill('-100')
  await gain.press('Enter')
  await expect(gain).toHaveAttribute('aria-invalid', 'true')
  await aligned(assets, gain)
  await gain.press('Escape')
  await openPanel(page, 'market')
  await page.getByTestId('tax-block').locator('summary').first().click()
  await aligned(field(page, 'capitalGainsTax'), field(page, 'taxAllowanceAnnual'))
  await expectNoHorizontalOverflow(page)
})

test('start a loss on a phone without a minus key, edit the digits and switch back without rounding', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const gain = field(page, 'initialUnrealizedGain')
  await expect(gain).toHaveValue('0')
  await toggle(page, gain)
  await page.keyboard.type('12,5')
  await expect(gain).toHaveValue('-12,5')
  await gain.press('Enter')
  const loss = await value(page, 'initialUnrealizedGain')
  expect(loss).toBeCloseTo(-90000, 6)
  await toggle(page, gain)
  await expect(gain).toHaveValue('12,5')
  await gain.press('Escape')
  await expect(gain).toHaveValue('-12,5')
  await expect.poll(() => value(page, 'initialUnrealizedGain')).toBe(loss)
  await expect(page.getByTestId('editor-currentAssets-sign')).toHaveCount(0)
  await expect(page.getByTestId('editor-annualSavings-sign')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('change the sign of a partial savings rate without losing the caret, the edit or Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const key = 'annualSavingsGrowthRate'
  const growth = field(page, key)
  const prior = await growth.inputValue()
  const plan = await value(page, key)
  const sign = await target(page, growth)
  await expect(sign).toHaveAccessibleName(/Vorzeichen.*Sparratenwachstum/i)
  await growth.fill('2,')
  await toggle(page, growth)
  await page.keyboard.type('375')
  await expect(growth).toHaveValue('-2,375')
  await expect.poll(() => value(page, key)).toBeCloseTo(-0.02375, 10)
  await growth.evaluate((e: HTMLInputElement) => e.setSelectionRange(2, 4))
  await toggle(page, growth)
  await expect(growth).toHaveValue('2,375')
  await expect
    .poll(() => growth.evaluate((e: HTMLInputElement) => [e.selectionStart, e.selectionEnd]))
    .toEqual([1, 3])
  await growth.press('Escape')
  await expect(growth).toHaveValue(prior)
  await expect.poll(() => value(page, key)).toBe(plan)
  await growth.fill('−1.125 %')
  await toggle(page, growth)
  await growth.press('Enter')
  await expect(growth).toHaveValue('1,125')
  await expect.poll(() => value(page, key)).toBeCloseTo(0.01125, 10)
  await expectNoHorizontalOverflow(page)
})

test('a refused bond loss can be corrected by touch, and volatility never offers a negative sign', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'market')
  const switcher = page.getByTestId('glide-path-toggle')
  if ((await switcher.getAttribute('aria-checked')) === 'false') await switcher.click()
  await page.getByTestId('glide-path-block').locator('details summary').click()
  const income = field(page, 'bondReturn')
  const sign = await target(page, income)
  await expect(sign).toHaveAccessibleName(/change sign.*bond/i)
  await expect(page.getByTestId('editor-bondVolatility-sign')).toHaveCount(0)
  const before = await value(page, 'bondReturn')
  await income.fill('6.125')
  await toggle(page, income)
  await income.press('Enter')
  await expect(income).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => value(page, 'bondReturn')).toBe(before)
  await toggle(page, income)
  await expect(income).not.toHaveAttribute('aria-invalid', 'true')
  await income.press('Enter')
  await expect(income).toHaveValue('6.125')
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await page.reload()
  await waitForResults(page)
  await expect.poll(() => value(page, 'bondReturn')).toBeCloseTo(0.06125, 10)
  await expectNoHorizontalOverflow(page)
})

test('a blank item growth rate can start negative by touch and keeps the sign when reopened', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  const list = page.getByTestId('cashflow-list')
  const edit = async () => {
    await list
      .getByTestId('cashflow-row-pension-statutory')
      .getByRole('button', { name: /^Edit:/ })
      .click()
    await list.getByRole('button', { name: 'Advanced options', exact: true }).click()
  }
  await edit()
  const growth = list.locator('#cashflow-growth-pension-statutory')
  await growth.fill('')
  await toggle(page, growth)
  await page.keyboard.type('1,25')
  await expect(growth).toHaveValue('-1,25')
  await expect(page.getByTestId('cashflow-taxable-pension-statutory-sign')).toHaveCount(0)
  await list.getByTestId('cashflow-save-pension-statutory').click()
  await expect(growth).toBeHidden()
  await edit()
  await expect(growth).toHaveValue('-1.25')
  await expectNoHorizontalOverflow(page)
})

test('setup supports the same sign change by keyboard, also when a zero portfolio disables the gain', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto('/en/setup')
  await expect(page.getByTestId('wizard-live-result')).toHaveAttribute('data-success-rate', /\d/, {
    timeout: 30000,
  })
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await next.click()
  const gain = page.locator('#initialUnrealizedGain')
  const growth = page.locator('#annualSavingsGrowthRate')
  const assets = page.locator('#currentAssets')
  const sign = await target(page, gain)
  await assets.fill('0')
  await expect(sign).toBeDisabled()
  await assets.fill('50000')
  await expect(sign).toBeEnabled()
  await growth.fill('1.125')
  await growth.press('Enter')
  const change = await target(page, growth)
  await change.focus()
  await page.keyboard.press('Space')
  await expect(growth).toBeFocused()
  await expect(growth).toHaveValue('-1.125')
  await next.click()
  await page
    .getByRole('list', { name: 'Setup steps' })
    .getByRole('button', { name: /Assets & Income/ })
    .click()
  await expect(growth).toHaveValue('-1.125')
  await expectNoHorizontalOverflow(page)
})

test('a refused rate explains the notation and shows the value one tap will restore', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const input = field(page, 'annualSavingsGrowthRate')
  const back = page.getByTestId('editor-annualSavingsGrowthRate-revert')
  await input.fill('−2.375 %')
  await input.press('Enter')
  await input.fill('1,2.5%')
  await input.press('Enter')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect.soft(input).toHaveAccessibleDescription(/2,5\s*%/)
  await expect(back).toContainText('-2,375')
  await expect(back.locator('span')).toBeVisible()
  await expect(input).toBeInViewport({ ratio: 0.99 })
  await expect(back).toBeInViewport({ ratio: 0.99 })
  await expectNoHorizontalOverflow(page)
  await back.click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('-2,375')
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
})

test('growth examples follow the amount, sign and price basis and disappear on invalid input', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  const list = page.getByTestId('cashflow-list')
  await list
    .getByTestId('cashflow-row-food')
    .getByRole('button', { name: /^Edit:/ })
    .click()
  await list.getByRole('button', { name: 'Advanced options', exact: true }).click()
  const amount = list.locator('#cashflow-amount-food')
  const growth = list.locator('#cashflow-growth-food')
  const preview = list.getByTestId('cashflow-growth-example')
  await growth.fill('2.75')
  await expect(preview).toContainText('1,200')
  await expect(preview).toContainText('1,233')
  await expect(preview).toContainText(/today.s euros/i)
  await toggle(page, growth)
  await expect(preview).toContainText('1,167')
  await expect(growth).toHaveAccessibleDescription(/1,167/)
  await list.locator('.budget-index input').click()
  await expect(preview).toContainText(/nominal/i)
  await amount.fill('100')
  await expect(preview).toContainText('97.25')
  await growth.fill('51')
  await expect(preview).toBeHidden()
  await growth.fill('-1,75')
  await expect(preview).toContainText('98.25')
  await amount.fill('0')
  await expect(preview).toBeHidden()
  await expectNoHorizontalOverflow(page)
  const flows = (await value(page, 'cashFlows')) as Array<{ id: string; amount: number }>
  expect(flows.find((item) => item.id === 'food')?.amount).toBe(1200)
})

test('one-off payments have no annual growth and switching back restores an unfinished rate', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  const list = page.getByTestId('cashflow-list')
  const row = list.getByTestId('cashflow-row-food')
  await row.getByRole('button', { name: /^Edit:/ }).click()
  await list.getByRole('button', { name: 'Advanced options', exact: true }).click()
  const growth = list.locator('#cashflow-growth-food')
  const frequency = list.locator('#cashflow-frequency-food')
  await growth.fill('-2.125')
  await chooseOption(frequency, 'One-off')
  await expect(growth).toBeHidden()
  await expect(list.getByTestId('cashflow-growth-example')).toBeHidden()
  await chooseOption(frequency, 'Annual')
  await expect(growth).toHaveValue('-2.125')
  await growth.fill('-')
  await chooseOption(frequency, 'One-off')
  await list.getByTestId('cashflow-save-food').click()
  await expect(frequency).toBeHidden()
  await expect(row).toBeVisible()
  const flows = (await value(page, 'cashFlows')) as Array<{ id: string; frequency: string }>
  const payment = flows.find((item) => item.id === 'food')
  expect(payment?.frequency).toBe('once')
  expect(payment).not.toHaveProperty('growthRate')
  await expectNoHorizontalOverflow(page)
})

test('a changing nominal payment keeps its precise rate in the list and is never called fixed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  const list = page.getByTestId('cashflow-list')
  const row = list.getByTestId('cashflow-row-food')
  await row.getByRole('button', { name: /^Edit:/ }).click()
  await list.getByRole('button', { name: 'Advanced options', exact: true }).click()
  await list.locator('.budget-index input').click()
  await list.locator('#cashflow-growth-food').fill('-2.125')
  await list.getByTestId('cashflow-save-food').click()
  await expect(row).toContainText('-2.125%')
  await expect(row).not.toContainText('fixed €')
  await expect(row).toContainText('no inflation adjustment')
  await expectNoHorizontalOverflow(page)
})

test('the full reset button fits below a rejected rate on a short phone with Save open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const input = field(page, 'annualSavingsGrowthRate')
  await input.fill('-2.375')
  await input.press('Enter')
  await expect(input).toHaveValue('-2,375')
  await input.fill('1,2.5%')
  await input.press('Enter')
  const back = page.getByTestId('editor-annualSavingsGrowthRate-revert')
  await expect(back).toBeVisible()
  await expect
    .poll(() =>
      input.evaluate((element) => {
        const panel = element.closest('.ws-panel-body')!.getBoundingClientRect()
        const warning = element.parentElement!.nextElementSibling!.getBoundingClientRect()
        return Math.max(
          warning.bottom - panel.bottom,
          panel.top - element.getBoundingClientRect().top
        )
      })
    )
    .toBeLessThanOrEqual(1)
  await back.click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('-2,375')
})
