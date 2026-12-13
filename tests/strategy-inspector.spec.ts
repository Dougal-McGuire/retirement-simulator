import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  nudgeLever,
  readPersistedState,
} from './helpers/workspace'

async function openRules(page: Page, locale = 'en', edit = false) {
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  if (edit) await nudgeLever(page)
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  const ready = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  const age = page.getByTestId('strategy-compare-age')
  const row = (id: string) => table.locator(`tr[data-strategy="${id}"]`)
  const open = (id: string) => table.getByTestId(`strategy-inspect-${id}`)
  const dialog = page.getByTestId('strategy-inspector')
  const plot = dialog.getByTestId('strategy-difference-plot')
  const save = dialog.getByTestId('strategy-save-variant')
  await ready()
  return { table, ready, open, row, age, dialog, plot, save }
}
const figure = (text: string) => Number(text.replace(/[^\d−-]/g, '').replace('−', '-'))

test('success opens a direct comparison using the selected year and the actual monthly medians', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { age, open, row, dialog, plot, table } = await openRules(page, 'de')
  const current = 'vanguardDynamic'
  const other = 'guytonKlinger'
  const button = open(other)
  await expect(table.getByRole('button', { name: /im Detail vergleichen/ })).toHaveCount(4)
  await expect(button).toHaveAttribute('aria-haspopup', 'dialog')
  await expect(table).toBeInViewport({ ratio: 0.999 })
  const original = await readPersistedState(page)
  await age.selectOption('75')
  const values = async (id: string) => ({
    rate: await row(id).getByTestId('strategy-compare-success').locator('strong').innerText(),
    monthly: await row(id).getByTestId('strategy-compare-monthly').locator('strong').innerText(),
  })
  const a = await values(current),
    b = await values(other)
  await button.click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('strategy-base-rate')).toHaveText(a.rate)
  await expect(dialog.getByTestId('strategy-preview-rate')).toHaveText(b.rate)
  await expect(dialog.getByTestId('strategy-base-amount')).toHaveText(a.monthly)
  await expect(dialog.getByTestId('strategy-preview-amount')).toHaveText(b.monthly)
  const delta = async () => figure(await dialog.getByTestId('strategy-spending-change').innerText())
  expect(await delta()).toBe(figure(b.monthly) - figure(a.monthly))
  await expect(plot).toHaveAttribute('aria-valuenow', '75')
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await expect(dialog.getByTestId('strategy-apply-selection')).toBeInViewport({ ratio: 0.999 })
  const final = await dialog.getByTestId('strategy-preview-amount').innerText()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button).toBeFocused()
  await expect(age).toHaveValue('90')
  expect((await values(other)).monthly).toBe(final)
  expect(await readPersistedState(page)).toEqual(original)
  await expectNoHorizontalOverflow(page)
})

test('a narrow screen compares the lower and upper spending figures, and can undo the chosen rule', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { age, open, dialog, row, plot } = await openRules(page)
  const other = 'percentOfPortfolio'
  const trigger = open(other)
  await expect(trigger).toBeVisible()
  const target = await trigger.boundingBox()
  expect(target?.height).toBeGreaterThanOrEqual(44)
  expect(target?.width).toBeGreaterThanOrEqual(44)
  await trigger.click()
  await expect(dialog.getByTestId('strategy-age')).toHaveValue('average')
  await plot.press('Home')
  await expect(plot).toHaveAttribute('aria-valuenow', '60')
  await plot.press('PageUp')
  await expect(plot).toHaveAttribute('aria-valuenow', '65')
  const amount = dialog.getByTestId('strategy-preview-amount')
  const median = figure(await amount.innerText())
  await dialog.getByTestId('strategy-measure-p10').click()
  const low = figure(await amount.innerText())
  expect(low).toBeLessThan(median)
  await dialog.getByTestId('strategy-measure-p90').click()
  const high = figure(await amount.innerText())
  expect(high).toBeGreaterThan(median)
  await expectNoHorizontalOverflow(page)
  await dialog.getByTestId('strategy-apply-selection').click()
  await expect(dialog).toHaveCount(0)
  await expect(row(other)).toHaveAttribute('data-active', 'true')
  await expect(age).toHaveValue('65')
  const range = await row(other)
    .getByTestId('strategy-compare-monthly')
    .locator(':scope > small')
    .innerText()
  expect(range).toContain(low.toLocaleString('en'))
  expect(range).toContain(high.toLocaleString('en'))
  await page.getByTestId('strategy-apply-undo').click()
  await expect(row('vanguardDynamic')).toHaveAttribute('data-active', 'true')
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('a rule variant keeps the other draft edits, shows a distinct name and leaves the draft open', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { open, dialog, save } = await openRules(page, 'de', true)
  const before = await readPersistedState(page)
  expect(before?.working?.retirementAge).toBe(61)
  await expect(open('fixedReal')).toBeVisible()
  await open('fixedReal').click()
  await dialog.getByTestId('strategy-alternative').selectOption('lifecycleDynamic')
  await save.click()
  const variant = page.getByTestId('scenario-plan-dialog')
  await expect(variant).toBeVisible()
  const field = variant.getByRole('textbox')
  await expect(field).toHaveValue('Lebenszyklus-Dynamik (B1)')
  await expect(variant.getByTestId('scenario-plan-changes').getByRole('listitem')).toHaveCount(2)
  await field.press('Escape')
  await expect(save).toBeFocused()
  await expect(dialog.getByTestId('strategy-alternative')).toHaveValue('lifecycleDynamic')
  await save.click()
  await field.fill('Basisplan')
  await expect(variant.getByTestId('plan-name-preview')).toContainText('Basisplan (2)')
  await variant.getByTestId('scenario-plan-confirm').click()
  await expect(variant).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('plan-created-toast')).toContainText('Basisplan (2)')
  expect(await readPersistedState(page)).toEqual(before)
  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans
  )
  expect(stored).toHaveLength(2)
  expect(stored[1]).toMatchObject({
    name: 'Basisplan (2)',
    params: { ...before!.working, withdrawalStrategy: 'lifecycleDynamic' },
  })
  await page.getByTestId('plan-created-toast-compare').click()
  await expect(page).toHaveURL(/#compare$/)
  await expect(page.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 30000 })
  await page.getByTestId('compare-exit').click()
  await expect(open('fixedReal')).toBeFocused()
})

test('the trial budget stays a test when creating a rule variant', async ({ page }) => {
  test.slow()
  const { ready, row, open, dialog, save } = await openRules(page)
  await page.getByTestId('strategy-compare-budget').click()
  const budget = page.getByTestId('strategy-budget-target')
  await budget.fill('10000')
  await budget.press('Enter')
  const held = row('fixedReal').getByTestId('strategy-compare-held').locator('strong')
  await expect(held).toHaveText('0%', { timeout: 60000 })
  await ready()
  await expect(open('fixedReal')).toBeVisible()
  await open('fixedReal').click()
  await expect(dialog.getByTestId('strategy-preview-held')).toHaveText('0%')
  await expect(dialog.getByTestId('strategy-trial-budget')).toContainText('10,000')
  await save.click()
  const variant = page.getByTestId('scenario-plan-dialog')
  await expect(variant.getByTestId('scenario-plan-changes').getByRole('listitem')).toHaveCount(1)
  await variant.getByTestId('scenario-plan-confirm').click()
  await expect(variant).toHaveCount(0)
  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans
  )
  expect(stored[1].params).toEqual({ ...stored[0].params, withdrawalStrategy: 'fixedReal' })
  expect(stored[1].params.lifestyleFloorMonthlyReal).toBe(0)
  await expect(budget).toHaveValue('10,000')
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('in phone landscape the rule and save actions remain in view, including with larger run counts', async ({
  page,
}) => {
  test.slow()
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    for (const params of [data.state.params, data.state.plans[0].params])
      params.simulationRuns = 1500
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.setViewportSize({ width: 568, height: 320 })
  const { open, dialog, save } = await openRules(page, 'de')
  const button = open('guytonKlinger')
  await expect(button).toBeVisible()
  await button.click()
  await expect(save).toBeInViewport({ ratio: 0.999 })
  await expect(dialog.getByTestId('strategy-apply-selection')).toBeInViewport({ ratio: 0.999 })
  await expectNoHorizontalOverflow(page)
  // The comparison caps the sample at 1,200. Even the longest counts
  // have to fit in their cells after rotating to the narrowest layout.
  await page.setViewportSize({ width: 320, height: 780 })
  const counts = dialog.locator('.rule-rates small')
  await expect(counts).toHaveCount(4)
  await expect(counts.first().locator('.rule-path-ratio')).toHaveText(/^\d+\/1200$/)
  const fitting = await counts.evaluateAll((nodes) =>
    nodes.every(
      (el) =>
        el.scrollWidth <= el.clientWidth + 1 &&
        el.clientHeight < parseFloat(getComputedStyle(el).lineHeight) * 1.1
    )
  )
  expect(fitting).toBe(true)
  await expect(save).toBeInViewport({ ratio: 0.99 })
  await expectNoHorizontalOverflow(page)
  await page.setViewportSize({ width: 568, height: 320 })
  await save.click()
  const variant = page.getByTestId('scenario-plan-dialog')
  await expect(variant.getByTestId('scenario-plan-changes').getByRole('listitem')).toHaveCount(1)
  await variant.getByTestId('scenario-plan-confirm').click()
  await expect(variant).toHaveCount(0)
  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans
  )
  expect(stored[1].params.simulationRuns).toBe(1500)
  expect(stored[1].params.withdrawalStrategy).toBe('guytonKlinger')
  await expect(button).toBeFocused()
  await expectNoHorizontalOverflow(page)
})

test('the chart scale matches the largest signed difference and neither year nor rate wraps mid-number', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { open, dialog, plot } = await openRules(page, 'de')
  await open('lifecycleDynamic').click()
  await dialog.getByTestId('strategy-measure-p10').click()
  await dialog.getByTestId('strategy-difference-peak').click()
  const delta = await dialog.getByTestId('strategy-spending-change').innerText()
  const scale = dialog.getByTestId('strategy-difference-plot-scale')
  await expect(scale).toContainText(delta)
  await expect(scale).toContainText('0 €')
  const singleLine = async () => {
    for (const node of await plot.locator('.cf-axis-label').all()) {
      const bounds = await node.boundingBox()
      expect(bounds?.height).toBeLessThan(19)
    }
    const heights = await dialog
      .locator('.rule-rates strong')
      .evaluateAll((nodes) =>
        nodes.map((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))
      )
    expect(heights.every((height) => height < 1.1)).toBe(true)
  }
  await singleLine()
  await page.setViewportSize({ width: 1194, height: 834 })
  await expect(scale).toContainText(delta)
  await singleLine()
  await expectNoHorizontalOverflow(page)
})

test('tapping an age at the edge reads that year even when its label spans several bars', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { open, dialog, plot } = await openRules(page, 'de')
  await open('fixedReal').click()
  const age = dialog.getByTestId('strategy-age')
  for (const year of ['90', '60']) {
    const label = plot.locator('.cf-axis-label').filter({ hasText: new RegExp('^' + year + '$') })
    await label.click({ position: { x: year === '90' ? 3 : 14, y: 8 } })
    await expect(age).toHaveValue(year)
    await expect(plot).toHaveAttribute('aria-valuenow', year)
  }
})

test('three-digit ages leave room for the selected year on a narrow phone', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const panel = page.getByTestId('edit-person')
  if ((await panel.getAttribute('aria-expanded')) !== 'true') await panel.click()
  const horizon = page.locator('#editor-endAge')
  await horizon.fill('110')
  await horizon.blur()
  await expect(page.getByTestId('bar-dirty')).toBeVisible()
  await page.getByTestId('withdrawal-tab-compare').click()
  await expect(page.getByTestId('strategy-compare-table')).toHaveAttribute('aria-busy', 'false', {
    timeout: 60000,
  })
  await page.setViewportSize({ width: 320, height: 740 })
  await page.getByTestId('strategy-inspect-guytonKlinger').click()
  const plot = page.getByTestId('strategy-difference-plot')
  const age = page.getByTestId('strategy-age')
  for (const year of ['102', '103', '110', '60']) {
    await age.selectOption(year)
    await expect(plot.locator('[data-current] .cf-axis-label')).toHaveText(year)
    const ticks = plot.locator('.cf-axis-label')
    const bounds = await ticks.evaluateAll((nodes) =>
      nodes.map((el) => el.getBoundingClientRect().toJSON())
    )
    expect(bounds.length).toBeGreaterThan(2)
    for (let i = 1; i < bounds.length; i++)
      expect(bounds[i].left - bounds[i - 1].right).toBeGreaterThanOrEqual(1)
  }
  await expectNoHorizontalOverflow(page)
})
