import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  holdRun,
  nudgeLever,
  openPanel,
  openSection,
  readPersistedState,
  successRate,
  test,
  waitForLeversMeasured,
  waitForResults,
} from './helpers/workspace'

const open = (page: Page) => page.getByTestId('combine-levers')
const dialog = (page: Page) => page.getByTestId('combined-impact')
const outcome = (page: Page) => dialog(page).getByTestId('combined-outcome')
const choice = (page: Page, id: string) => dialog(page).getByTestId('combine-' + id)

async function ready(page: Page) {
  const panel = outcome(page)
  await expect(panel).toHaveAttribute('data-rate', /\d/, { timeout: 45000 })
  const figures = await panel.evaluate((element) =>
    ['rate', 'median', 'p10'].map((key) => element.getAttribute('data-' + key))
  )
  expect(figures.every((value) => value && Number.isFinite(Number(value)))).toBe(true)
  return figures
}

test('try changes together on the draft, apply a subset, then undo only that selection', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await openSection(page, 'levers')
  await waitForLeversMeasured(page)
  const before = await readPersistedState(page)
  await open(page).click()
  const ui = dialog(page)
  await expect(ui).toHaveAccessibleName('Try changes together')
  await expect(ui.getByRole('checkbox', { checked: true })).toHaveCount(3)
  await expect(ui).toContainText('61 → 63')
  await expect(ui).toContainText('€48,000 → €52,800')
  const all = await ready(page)
  expect(await readPersistedState(page)).toEqual(before)
  const calculation = await holdRun(page, 63)
  await choice(page, 'moreSavings').uncheck()
  await calculation.held()
  await expect(outcome(page)).not.toHaveAttribute('data-rate', /\d/)
  await expect(ui.getByTestId('combine-apply')).toBeDisabled()
  await expect(ui.getByTestId('combine-save')).toBeDisabled()
  // The pending answer for retirement plus spending must not surface on
  // a different selection, even if it completes after the latest click.
  await choice(page, 'moreSavings').check()
  await choice(page, 'lowerSpending').uncheck()
  await expect(outcome(page)).not.toHaveAttribute('data-rate', /\d/)
  await calculation.release()
  const [rate, median] = await ready(page)
  expect(median).not.toEqual(all[1])
  expect(await readPersistedState(page)).toEqual(before)
  await ui.getByTestId('combine-apply').click()
  await expect(ui).toHaveCount(0)
  await expect(open(page)).toBeFocused()
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(rate)
  await expect
    .poll(async () =>
      Math.round(Number(await page.getByTestId('end-assets').getAttribute('data-value')))
    )
    .toBe(Number(median))
  const changed = await readPersistedState(page)
  expect(changed?.working).toMatchObject({
    retirementAge: 63,
    annualSavings: 52800,
    simulationRuns: before?.working?.simulationRuns,
  })
  expect(changed?.working?.cashFlows).toEqual(before?.working?.cashFlows)
  expect(changed?.storedPlan).toEqual(before?.storedPlan)
  await page.getByTestId('combined-applied-toast-undo').click()
  await expect.poll(() => readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('save only the selected changes as a plan, including scheduled spending and excluding one-offs', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/de')
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  await openSection(page, 'levers')
  await open(page).click()
  const ui = dialog(page)
  await expect(ui).toHaveAccessibleName('Änderungen gemeinsam testen')
  await choice(page, 'laterRetirement').uncheck()
  const before = await readPersistedState(page)
  const [rate] = await ready(page)
  await expect(ui).toContainText('zeitlich begrenzter Posten')
  await expectNoHorizontalOverflow(page)
  const save = ui.getByTestId('combine-save')
  await save.click()
  const copy = page.getByTestId('scenario-plan-dialog')
  await expect(copy.getByTestId('scenario-plan-changes')).toContainText('Pflegekosten')
  await expect(copy.getByTestId('scenario-plan-changes')).not.toContainText('Dachsanierung')
  await page.keyboard.press('Escape')
  await expect(save).toBeFocused()
  await expect(choice(page, 'laterRetirement')).not.toBeChecked()
  await save.click()
  await copy.getByRole('textbox').fill('Gemeinsamer Test')
  await copy.getByTestId('scenario-plan-confirm').click()
  await expect(ui).toHaveCount(0)
  await expect(page.getByTestId('plan-created-toast')).toContainText('Gemeinsamer Test')
  expect(await readPersistedState(page)).toEqual(before)
  const proposal = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('retirement-simulator-store')!).state.plans.find(
        (p: { name: string }) => p.name === 'Gemeinsamer Test'
      )?.params
  )
  expect(proposal).toMatchObject({
    retirementAge: 62,
    annualSavings: 48400,
    simulationRuns: before?.working?.simulationRuns,
  })
  expect(proposal.cashFlows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'demo-care', amount: 1980 }),
      expect.objectContaining({ id: 'demo-roof', amount: 28000 }),
      expect.objectContaining({ id: 'demo-inheritance', amount: 80000 }),
    ])
  )
  await page.getByTestId('plan-created-toast-switch').click()
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(rate)
  await expectNoHorizontalOverflow(page)
})

test('a failed combination can be retried, then cleared or dismissed without editing the plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await openSection(page, 'levers')
  await waitForLeversMeasured(page)
  const before = await readPersistedState(page)
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = new Proxy(send, {
      apply(target, worker, [message, ...args]) {
        if (message?.params?.retirementAge === 62 && message.params.annualSavings === 52800) {
          Worker.prototype.postMessage = send
          throw new Error('Combination comparison failed')
        }
        return Reflect.apply(target, worker, [message, ...args])
      },
    })
  })
  await open(page).press('Enter')
  const ui = dialog(page)
  const apply = ui.getByTestId('combine-apply')
  const save = ui.getByTestId('combine-save')
  const retry = ui.getByTestId('combine-retry')
  await expect(retry).toBeVisible({ timeout: 30000 })
  await expect(apply).toBeDisabled()
  await expect(save).toBeDisabled()
  await retry.press('Enter')
  await ready(page)
  await expect(apply).toBeEnabled()
  await expect(save).toBeEnabled()
  for (const checkbox of await ui.getByRole('checkbox').all()) await checkbox.uncheck()
  await expect(outcome(page)).not.toHaveAttribute('data-rate', /\d/)
  await expect(apply).toBeDisabled()
  await expect(save).toBeDisabled()
  await choice(page, 'laterRetirement').check()
  const [rate] = await ready(page)
  await expect(apply).toBeEnabled()
  await expect(ui).toBeInViewport({ ratio: 0.98 })
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await expect(open(page)).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
  const row = page.locator('[data-lever="laterRetirement"]')
  await expect(row.locator('.ws-levers-effect-result')).toContainText(
    Number(rate).toLocaleString('en', { maximumFractionDigits: 1 }) + '%'
  )
})

test('unavailable choices stay out of a trial and real balances match the applied plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  await openPanel(page, 'savings')
  const annual = page.locator('#editor-annualSavings')
  await annual.fill('0')
  await annual.blur()
  await openSection(page, 'levers')
  await waitForLeversMeasured(page)
  await page.getByTestId('display-toggle').getByRole('radio', { name: "Today's €" }).click()
  await open(page).click()
  await expect(choice(page, 'moreSavings')).toBeDisabled()
  await expect(choice(page, 'moreSavings')).not.toBeChecked()
  await expect(dialog(page).getByRole('checkbox', { checked: true })).toHaveCount(2)
  await expect(dialog(page)).toContainText("Today's €")
  const [rate, median] = await ready(page)
  await dialog(page).getByTestId('combine-apply').click()
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(rate)
  await expect
    .poll(async () =>
      Math.round(Number(await page.getByTestId('end-assets').getAttribute('data-value')))
    )
    .toBe(Number(median))
  const state = await readPersistedState(page)
  expect(state?.working).toMatchObject({ retirementAge: 62, annualSavings: 0 })
  expect(state?.working?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', amount: 1080 })
  )
  await expectNoHorizontalOverflow(page)
})

test('trying a combination includes an open item only after a deliberate choice', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  const before = await readPersistedState(page)
  await openPanel(page, 'flows')
  await page.getByTestId('cashflow-row-food').locator('[data-row-action=edit]').click()
  const amount = page.locator('#cashflow-amount-food')
  await amount.fill('0')
  await openSection(page, 'levers')
  await open(page).click()
  await expect(amount).toBeFocused()
  await expect(amount).toHaveAttribute('aria-invalid', 'true')
  await amount.fill('1000')
  await openSection(page, 'levers')
  await open(page).click()
  const prompt = page.getByTestId('spending-pending')
  await expect(prompt).toContainText('€1,000')
  await prompt.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.locator('#cashflow-name-food')).toBeFocused()
  await expect(amount).toHaveValue('1,000')
  expect(await readPersistedState(page)).toEqual(before)
  await openSection(page, 'levers')
  await open(page).click()
  await prompt.getByRole('button', { name: 'Include in draft' }).click()
  await ready(page)
  await expect(choice(page, 'lowerSpending')).toHaveAccessibleDescription(/€5,042 → €4,538/)
  const baseline = await readPersistedState(page)
  expect(baseline?.working?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', amount: 1000 })
  )
  expect(baseline?.storedPlan).toEqual(before?.storedPlan)
  await dialog(page).getByTestId('combine-apply').click()
  await expect(page.getByTestId('combined-applied-toast-undo')).toBeVisible()
  expect((await readPersistedState(page))?.working?.cashFlows).toContainEqual(
    expect.objectContaining({ id: 'food', amount: 900 })
  )
  await page.getByTestId('combined-applied-toast-undo').click()
  await expect.poll(() => readPersistedState(page)).toEqual(baseline)
})

test('a full library still allows a trial over all historical years, with Apply and Undo', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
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
  await waitForResults(page)
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await expect(page.getByTestId('market-model-historical-notice')).toContainText('125 start years')
  await openSection(page, 'levers')
  await waitForLeversMeasured(page)
  const before = await readPersistedState(page)
  await open(page).click()
  const [rate, median] = await ready(page)
  const ui = dialog(page)
  await expect(ui).toContainText('125 historical start years')
  await expect(ui).toContainText('Plan limit reached (12)')
  await expect(ui.getByTestId('combine-save')).toBeDisabled()
  await ui.getByTestId('combine-apply').click()
  await expect.poll(() => successRate(page), { timeout: 30000 }).toBe(rate)
  await expect
    .poll(async () =>
      Math.round(Number(await page.getByTestId('end-assets').getAttribute('data-value')))
    )
    .toBe(Number(median))
  const changed = await readPersistedState(page)
  expect(changed?.working).toMatchObject({
    retirementAge: 62,
    annualSavings: 52800,
    marketModel: 'historical',
  })
  await page.getByTestId('combined-applied-toast-undo').click()
  await expect.poll(() => readPersistedState(page)).toEqual(before)
})

test('a short landscape screen keeps the latest rate in view and can jump to the full outcome and back', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  await openSection(page, 'levers')
  await open(page).click()
  const ui = dialog(page)
  const jump = ui.getByTestId('combine-jump')
  const [all] = await ready(page)
  const format = (value: string | null) =>
    (Number(value) / 100).toLocaleString('de-DE', { style: 'percent', maximumFractionDigits: 1 })
  await expect(jump).toBeInViewport({ ratio: 0.99 })
  await expect(jump).toContainText(format(all))
  await expect(jump).toContainText('Ergebnis')
  await choice(page, 'lowerSpending').uncheck()
  const [pair] = await ready(page)
  expect(pair).not.toBe(all)
  await expect(jump).toContainText(format(pair))
  await expect(jump).toBeInViewport({ ratio: 0.99 })
  await jump.click()
  await expect(ui.locator('#combination-result')).toBeInViewport({ ratio: 0.99 })
  await expect(ui.locator('#combination-result')).toBeFocused()
  await expect(jump).toContainText('Auswahl')
  await page.setViewportSize({ width: 500, height: 320 })
  // Even the longest projected amount and its unit fit on one line.
  const values = ui.locator('.ws-combine-values strong')
  await expect(values).toHaveCount(3)
  expect(
    await values.evaluateAll((elements) =>
      elements.every(
        (el) => el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight))
      )
    )
  ).toBe(true)
  await jump.press('Enter')
  await expect(choice(page, 'laterRetirement')).toBeInViewport({ ratio: 0.99 })
  await expect(jump).toContainText('Ergebnis')
  for (const name of ['combine-apply', 'combine-save']) {
    await expect(ui.getByTestId(name)).toBeInViewport({ ratio: 0.99 })
  }
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await expect(open(page)).toBeFocused()
})
