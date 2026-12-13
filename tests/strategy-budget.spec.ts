import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  holdRun,
  readPersistedState,
  test,
} from './helpers/workspace'

async function openComparison(page: Page, locale = 'en') {
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  const ready = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  const fixed = table.locator('[data-strategy="fixedReal"]')
  const current = table.locator('tr[data-active]')
  return { table, ready, fixed, current }
}

test('spending can be inspected at each retirement age without changing the plan', async ({
  page,
}) => {
  test.slow()
  const { table, ready, current } = await openComparison(page)
  const age = page.getByTestId('strategy-compare-age')
  await expect(age).toBeVisible()
  await ready()
  const monthly = current.getByTestId('strategy-compare-monthly').locator('strong')
  const lifetime = current.getByTestId('strategy-compare-lifetimeSpending')
  const average = await monthly.innerText()
  const total = await lifetime.innerText()
  await age.selectOption('60')
  await expect(table.getByRole('columnheader', { name: /Spread at 60/ })).toBeVisible()
  const atRetirement = await monthly.innerText()
  await age.selectOption('88')
  await expect(monthly).not.toHaveText(atRetirement)
  await expect(lifetime).toHaveText(total, { useInnerText: true })
  await expect(table.getByRole('columnheader', { name: /Spread at 88/ })).toBeVisible()
  await age.selectOption('average')
  await expect(monthly).toHaveText(average)
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('the monthly target is independent of success, exact by default and reversible', async ({
  page,
}) => {
  test.slow()
  const { table, ready, fixed, current } = await openComparison(page)
  const budget = page.getByTestId('strategy-compare-budget')
  await budget.click()
  const input = page.getByTestId('strategy-budget-target')
  await expect(input).toHaveValue('5,241.67')
  await ready()
  const held = fixed.getByTestId('strategy-compare-held').locator('strong')
  const baseline = await held.innerText()
  expect(baseline).not.toBe('0%')
  const success = current.getByTestId('strategy-compare-success').locator('strong')
  const original = await success.innerText()
  await input.fill('10000')
  await input.press('Enter')
  await expect(held).toHaveText('0%', { timeout: 60000 })
  await ready()
  await expect(success).toHaveText(original)
  await expect(fixed.getByTestId('strategy-compare-firstGap')).toContainText('60')
  await page.getByTestId('strategy-budget-reset').click()
  await ready()
  await expect(held).toHaveText(baseline)
  expect((await readPersistedState(page))?.draft).toBeNull()
  await table.getByTestId('strategy-compare-apply-fixedReal').click()
  await expect(current).toHaveAttribute('data-strategy', 'fixedReal')
  await expect(held).toHaveText(baseline)
  await expect(table).toHaveAttribute('aria-busy', 'false')
  expect((await readPersistedState(page))?.working?.lifestyleFloorMonthlyReal).toBe(0)
})

test('an unfinished target stays separate from results and can be corrected on a narrow phone', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 780 })
  const { table, ready, fixed } = await openComparison(page, 'de')
  await page.getByTestId('strategy-compare-age').selectOption('75')
  await page.getByTestId('strategy-compare-budget').click()
  const input = page.getByTestId('strategy-budget-target')
  await input.fill('0')
  await input.press('Enter')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toBeFocused()
  await input.fill('4000')
  await input.press('Enter')
  await input.fill('10000')
  await page.getByTestId('strategy-budget-submit').click()
  await ready()
  const gap = fixed.getByTestId('strategy-compare-firstGap')
  await expect(fixed.getByTestId('strategy-compare-held').locator('strong')).toHaveText(/0\s*%/)
  await expect(gap).toBeHidden()
  const more = page.getByTestId('strategy-compare-details')
  await more.click()
  await expect(gap).toBeVisible()
  await expect(gap).toContainText('60')
  await expect(table.getByTestId('strategy-compare-row')).toHaveCount(5)
  expect(await table.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.getByTestId('strategy-compare-budget').click()
  await expect(page.getByTestId('strategy-compare-age')).toHaveValue('75')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('adopts a tested amount as a reporting minimum only on request, preserving cents and all five results', async ({
  page,
}) => {
  test.slow()
  const { table, ready, current } = await openComparison(page, 'de')
  await page.getByTestId('strategy-compare-budget').click()
  const input = page.getByTestId('strategy-budget-target')
  await input.fill('4200,75')
  await input.press('Enter')
  await ready()
  const adopt = page.getByTestId('strategy-budget-adopt')
  await expect(adopt).toContainText('4.200,75')
  const held = current.getByTestId('strategy-compare-held').locator('strong')
  const before = await held.innerText()
  expect((await readPersistedState(page))?.draft).toBeNull()
  await adopt.click()
  await expect(page.locator('#planner-lifestyleFloorMonthlyReal')).toHaveValue('4.200,75')
  await expect(table).toHaveAttribute('aria-busy', 'false')
  await expect(held).toHaveText(before)
  await expect(adopt).toBeHidden()
  const plan = await readPersistedState(page)
  expect(plan?.draft?.lifestyleFloorMonthlyReal).toBe(4200.75)
  expect(plan?.storedPlan?.lifestyleFloorMonthlyReal).toBe(0)
  expect(plan?.draft?.withdrawalStrategy).toBe(plan?.storedPlan?.withdrawalStrategy)
  await input.fill('1')
  await input.press('Enter')
  await page.getByTestId('strategy-budget-reset').click()
  await expect(input).toHaveValue('4.200,75')
  await ready()
  await expect(held).toHaveText(before)
  await page.getByTestId('strategy-minimum-undo').click()
  await expect(page.locator('#planner-lifestyleFloorMonthlyReal')).toHaveValue('0')
  await expect(input).toHaveValue('5.241,67')
  expect((await readPersistedState(page))?.working?.lifestyleFloorMonthlyReal).toBe(0)
})

test('one age marker compares the five spending histories at the same age as the table', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 890 })
  const { ready, table, fixed, current } = await openComparison(page, 'de')
  await ready()
  const age = page.getByTestId('strategy-compare-age')
  const history = page.getByTestId('strategy-compare-history')
  const medians = () =>
    table.getByTestId('strategy-compare-monthly').locator('strong').allTextContents()
  const selection = () =>
    table
      .getByTestId('strategy-compare-row')
      .evaluateAll((rows) => rows.map((row) => row.dataset.strategy))
  const rowOrder = await selection()
  const baseline = (await readPersistedState(page))?.working
  await age.selectOption('75')
  const at75 = await medians()
  await age.selectOption('90')
  const final = await medians()
  await age.selectOption('65')
  await expect(history).toBeVisible()
  await history.click()
  await expect(history).toHaveAttribute('aria-pressed', 'true')
  await expect(table.getByTestId('strategy-series')).toHaveCount(5)
  await expect(current.getByTestId('strategy-series')).toHaveAttribute('data-age', '65')
  const plot = fixed.getByTestId('strategy-series')
  const bounds = (await plot.boundingBox())!
  await plot.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } })
  await expect(age).toHaveValue('75')
  await expect.poll(medians).toEqual(at75)
  const keyboard = table.getByRole('slider')
  await expect(keyboard).toHaveCount(1)
  await expect(keyboard).toHaveAttribute('aria-valuenow', '75')
  await expect(keyboard).toHaveAttribute('aria-valuetext', /75/)
  await keyboard.press('End')
  await expect(age).toHaveValue('90')
  await expect.poll(medians).toEqual(final)
  await keyboard.press('ArrowLeft')
  await expect(age).toHaveValue('89')
  await keyboard.press('Home')
  await expect(age).toHaveValue('60')
  await expect(history).toBeVisible()
  await history.click()
  await expect(history).toHaveAttribute('aria-pressed', 'false')
  await expect(age).toHaveValue('60')
  expect(await selection()).toEqual(rowOrder)
  expect((await readPersistedState(page))?.working).toEqual(baseline)
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('applying a rule from the spending history is reversible and retains the selected year', async ({
  page,
}) => {
  test.slow()
  const { table, ready, current } = await openComparison(page)
  await ready()
  const initial = await current.getAttribute('data-strategy')
  const age = page.getByTestId('strategy-compare-age')
  const history = page.getByTestId('strategy-compare-history')
  await expect(history).toBeVisible()
  await history.click()
  await expect(age).toHaveValue('60')
  await age.selectOption('77')
  await table.getByTestId('strategy-compare-apply-fixedReal').click()
  await expect(current).toHaveAttribute('data-strategy', 'fixedReal')
  await expect(age).toHaveValue('77')
  await expect(table.getByTestId('strategy-reference-line')).toHaveCount(4)
  await page.getByTestId('strategy-apply-undo').click()
  await expect(current).toHaveAttribute('data-strategy', initial!)
  await expect(age).toHaveValue('77')
  await expect(history).toHaveAttribute('aria-pressed', 'true')
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('phone charts remain readable and linked after testing a budget or returning from Inputs', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  const { ready, table, fixed } = await openComparison(page, 'de')
  await ready()
  const age = page.getByTestId('strategy-compare-age')
  const history = page.getByTestId('strategy-compare-history')
  const budget = page.getByTestId('strategy-compare-budget')
  await expect(history).toBeInViewport()
  await expect.poll(async () => (await budget.boundingBox())!.y).toBe((await age.boundingBox())!.y)
  await history.click()
  for (const width of [320, 350, 375, 430, 760, 844, 1024, 1194]) {
    await page.setViewportSize({ width, height: 834 })
    await expectNoHorizontalOverflow(page)
    const plots = table.getByTestId('strategy-series')
    await expect(plots).toHaveCount(5)
    await expect
      .poll(() =>
        plots.evaluateAll((nodes) =>
          nodes.every((el) => el.clientHeight >= 44 && el.clientWidth >= 100)
        )
      )
      .toBe(true)
    if (width <= 430) {
      // The finger must stay over the same plot when longer numbers appear.
      const positions = () =>
        plots.evaluateAll((nodes) =>
          nodes.map((el) => Math.round(el.getBoundingClientRect().top + scrollY))
        )
      await age.selectOption('60')
      const before = await positions()
      await age.selectOption('75')
      expect(await positions(), 'plot positions at ' + width + 'px').toEqual(before)
    }
  }
  await page.setViewportSize({ width: 320, height: 740 })
  await age.selectOption('90')
  const tick = table.locator('.ws-strategy-tick')
  await expect.poll(() => tick.evaluate((el) => el.clientHeight)).toBeLessThan(24)
  await age.selectOption('61')
  const firstAge = table.locator('.ws-strategy-axis [aria-hidden=true]').filter({ hasText: /^60$/ })
  await expect(firstAge).toBeHidden()
  const plot = fixed.getByTestId('strategy-series')
  const bounds = (await plot.boundingBox())!
  await plot.click({ position: { x: bounds.width * 0.6, y: bounds.height / 2 } })
  await expect(age).toHaveValue('78')
  await page.getByTestId('mode-edit').click()
  await page.getByTestId('section-link-withdrawal').click()
  await expect(age).toHaveValue('78')
  await budget.click()
  await expect(page.getByTestId('strategy-budget-target')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await budget.click()
  await expect(age).toHaveValue('78')
  await expect(plot).toHaveAttribute('data-age', '78')
  await age.selectOption('average')
  await expect(history).toHaveAttribute('aria-pressed', 'false')
  await expect(table.getByTestId('strategy-series')).toHaveCount(0)
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('hover previews all five rules, while a scrub selects the year without restarting the comparison', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 930 })
  const { ready, table } = await openComparison(page)
  await ready()
  const age = page.getByTestId('strategy-compare-age')
  await age.selectOption('70')
  await page.getByTestId('strategy-compare-history').click()
  const plots = table.getByTestId('strategy-series')
  const plot = plots.nth(2)
  await expect(plot).toBeInViewport({ ratio: 1 })
  const watcher = await table.evaluateHandle((el) => {
    const busy = { changes: 0 }
    const observer = new MutationObserver((list) => {
      busy.changes += list.length
    })
    observer.observe(el, { attributes: true, attributeFilter: ['aria-busy'] })
    return { busy, observer }
  })
  const markers = () => plots.evaluateAll((nodes) => nodes.map((el) => el.getAttribute('data-age')))
  const box = (await plot.boundingBox())!
  const move = (fraction: number) =>
    page.mouse.move(box.x + box.width * fraction, box.y + box.height / 2, { steps: 4 })
  await move(0.1)
  await expect.poll(markers).toEqual(Array(5).fill('63'))
  await expect(age).toHaveValue('70')
  await move(-0.15)
  await expect.poll(markers).toEqual(Array(5).fill('70'))
  await move(0.1)
  await page.mouse.down()
  await move(0.8)
  await expect.poll(markers).toEqual(Array(5).fill('84'))
  await page.mouse.up()
  await move(-0.15)
  await expect(age).toHaveValue('84')
  await expect.poll(markers).toEqual(Array(5).fill('84'))
  await expect(table.getByRole('slider')).toHaveAttribute('aria-valuetext', /84.*€/)
  await expect(table).toHaveAttribute('aria-busy', 'false')
  expect(
    await watcher.evaluate(({ busy, observer }) => {
      observer.disconnect()
      return busy.changes
    })
  ).toBe(0)
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('retirement averages distinguish success from holding a monthly budget every year, using the exact test results', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, ready, fixed, current } = await openComparison(page, 'de')
  await ready()
  const original = await readPersistedState(page)
  const amount = page.getByTestId('strategy-overview-target')
  await expect(amount).toBeVisible()
  await expect(amount).toContainText('5.241,67')
  const rows = table.getByTestId('strategy-compare-row')
  const measures = table.getByTestId('strategy-compare-held')
  await expect(measures).toHaveCount(5)
  await expect(measures.first()).toBeVisible()
  await expect(rows.last()).toBeInViewport({ ratio: 0.98 })
  const values = () => measures.locator('strong').allTextContents()
  const summary = await values()
  const held = await current.getByTestId('strategy-compare-held').locator('strong').innerText()
  const rate = await current.getByTestId('strategy-compare-success').locator('strong').innerText()
  expect(held).not.toEqual(rate)
  await expect(fixed.getByTestId('strategy-compare-held').locator('strong')).not.toHaveText(
    /^0\s*%/
  )
  const inspect = table.getByTestId('strategy-inspect-fixedReal')
  await inspect.click()
  const inspector = page.getByTestId('strategy-inspector')
  await expect(inspector.getByTestId('strategy-preview-held')).toHaveText(summary[0])
  const ticks = inspector.getByTestId('strategy-difference-plot').locator('.cf-axis-label')
  await expect(ticks.first()).toBeInViewport({ ratio: 0.99 })
  await expect(ticks.last()).toBeInViewport({ ratio: 0.99 })
  await expect(inspector.getByTestId('strategy-save-variant')).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press('Escape')
  await expect(inspect).toBeFocused()
  const busy = await table.evaluateHandle((el) => {
    const transitions: string[] = []
    const observer = new MutationObserver((records) => {
      for (const record of records) transitions.push(record.oldValue ?? '')
    })
    observer.observe(el, {
      attributes: true,
      attributeFilter: ['aria-busy'],
      attributeOldValue: true,
    })
    return { transitions, observer }
  })
  const budget = page.getByTestId('strategy-compare-budget')
  await budget.click()
  await expect(page.getByTestId('strategy-budget-target')).toHaveValue('5.241,67')
  await expect(table).toHaveAttribute('aria-busy', 'false')
  expect(await values()).toEqual(summary)
  await budget.click()
  await expect(amount).toBeVisible()
  const age = page.getByTestId('strategy-compare-age')
  await age.selectOption('80')
  await expect(amount).toBeHidden()
  await expect(table.getByRole('columnheader', { name: /Untergrenze mit\s*80/ })).toBeVisible()
  await expect(table.getByRole('columnheader', { name: /Spanne mit\s*80/ })).toBeVisible()
  await age.selectOption('average')
  await expect(amount).toBeVisible()
  expect(await values()).toEqual(summary)
  expect(
    await busy.evaluate(({ observer, transitions }) => {
      observer.disconnect()
      return transitions
    })
  ).toEqual([])
  await busy.dispose()
  expect(await readPersistedState(page)).toEqual(original)
  await expectNoHorizontalOverflow(page)
})

test('a tested amount stays labelled on the overview and in the comparison without editing the minimum', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 900 })
  const { table, ready, fixed } = await openComparison(page)
  const before = await readPersistedState(page)
  const budget = page.getByTestId('strategy-compare-budget')
  await budget.click()
  const input = page.getByTestId('strategy-budget-target')
  await input.fill('10000.25')
  await input.press('Enter')
  await expect(fixed.getByTestId('strategy-compare-held').locator('strong')).toHaveText('0%', {
    timeout: 60000,
  })
  await ready()
  await budget.click()
  const amount = page.getByTestId('strategy-overview-target')
  await expect(amount).toContainText('10,000.25')
  await expect(amount).toContainText(/test/i)
  await expect(fixed.getByTestId('strategy-compare-held').locator('strong')).toHaveText('0%')
  await expect(page.getByTestId('strategy-budget-adopt')).toBeHidden()
  const inspect = table.getByTestId('strategy-inspect-fixedReal')
  await inspect.click()
  const dialog = page.getByTestId('strategy-inspector')
  await expect(dialog.getByTestId('strategy-preview-held')).toHaveText('0%')
  await expect(dialog.getByTestId('strategy-trial-budget')).toContainText('10,000.25')
  await page.keyboard.press('Escape')
  await expect(inspect).toBeFocused()
  await budget.click()
  await page.getByTestId('strategy-budget-reset').click()
  await ready()
  await budget.click()
  await expect(amount).toContainText('5,241.67')
  await expect(fixed.getByTestId('strategy-compare-held').locator('strong')).not.toHaveText('0%')
  expect(await readPersistedState(page)).toEqual(before)
})

test('the narrow overview keeps budget coverage legible next to each rule and total spending one tap away', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 780 })
  const { table, ready, fixed } = await openComparison(page, 'de')
  await ready()
  const original = await readPersistedState(page)
  const amount = page.getByTestId('strategy-overview-target')
  await expect(amount).toContainText('5.241,67')
  await expect(amount).toBeVisible()
  const coverage = table.getByTestId('strategy-compare-held')
  await expect(coverage).toHaveCount(5)
  for (const item of await coverage.all()) {
    await expect(item.locator('strong')).toBeVisible()
    await expect(item).toContainText(/von\s*500/)
    const lines = await item
      .locator('small, .ws-strategy-label')
      .evaluateAll((nodes) =>
        nodes.map((el) =>
          Math.round(
            el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)
          )
        )
      )
    expect(lines).toEqual([1, 1])
    expect(await item.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await expect(fixed.getByTestId('strategy-compare-monthly')).toBeVisible()
  const total = fixed.getByTestId('strategy-compare-lifetimeSpending')
  await expect(total).toBeHidden()
  const details = page.getByTestId('strategy-compare-details')
  await details.click()
  await expect(total).toBeVisible()
  await expect(coverage.first()).toBeVisible()
  await details.click()
  await expect(total).toBeHidden()
  await expectNoHorizontalOverflow(page)
  await expect(table.getByTestId('strategy-compare-row')).toHaveCount(5)
  expect(await readPersistedState(page)).toEqual(original)
})

test('without a recurring spending target the table still compares all rules and accepts a local budget test', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page, '/de/simulation')
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    for (const params of [data.state.params, data.state.plans[0].params]) {
      params.customExpenses = []
      params.lifestyleFloorMonthlyReal = 0
      params.monthlyPension = 0
      params.cashFlows = [
        {
          id: 'oneoff',
          name: 'Laptop',
          amount: 1200,
          kind: 'expense',
          frequency: 'once',
          startAge: 68,
        },
      ]
    }
    localStorage.setItem(key, JSON.stringify(data))
  })
  const { table, ready } = await openComparison(page)
  await ready()
  await expect(table.getByTestId('strategy-compare-success').locator('strong')).toHaveCount(5)
  await expect(page.getByTestId('strategy-overview-target')).toBeHidden()
  const budget = page.getByTestId('strategy-compare-budget')
  await budget.click()
  const input = page.getByTestId('strategy-budget-target')
  await expect(input).toHaveValue('')
  await input.fill('500')
  await input.press('Enter')
  await ready()
  await budget.click()
  await expect(page.getByTestId('strategy-overview-target')).toContainText('500')
  await expect(table.getByTestId('strategy-compare-held')).toHaveCount(5)
  expect((await readPersistedState(page))?.working?.lifestyleFloorMonthlyReal).toBe(0)
})

test('while coverage is being counted the active rule already shows its monthly figures, with no stale count after a new test', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const original = await readPersistedState(page)
  const first = await holdRun(page, 60)
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  const row = table.locator('tr[data-active]')
  const monthly = row.getByTestId('strategy-compare-monthly').locator('strong')
  const rate = row.getByTestId('strategy-compare-success').locator('strong')
  const held = row.getByTestId('strategy-compare-held')
  const done = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await first.held()
  await expect(table).toHaveAttribute('aria-busy', 'true')
  await expect(monthly).toContainText('€')
  const before = await monthly.innerText()
  await expect(rate).toContainText('%')
  await expect(held.locator('.ws-skeleton')).toBeVisible()
  await first.release()
  await done()
  await expect(monthly).toHaveText(before)
  await expect(held.locator('strong')).toContainText('%')
  const budget = page.getByTestId('strategy-compare-budget')
  await budget.click()
  const input = page.getByTestId('strategy-budget-target')
  const next = await holdRun(page, 60)
  await input.fill('10000')
  await input.press('Enter')
  await next.held()
  await budget.click()
  await expect(page.getByTestId('strategy-overview-target')).toContainText('10,000')
  await expect(held.locator('strong')).toHaveCount(0)
  await expect(table.getByTestId('strategy-compare-held').locator('.ws-skeleton')).toHaveCount(5)
  await expect(monthly).toHaveText(before)
  await next.release()
  await done()
  await expect(
    table
      .locator('[data-strategy=fixedReal]')
      .getByTestId('strategy-compare-held')
      .locator('strong')
  ).toHaveText('0%')
  expect(await readPersistedState(page)).toEqual(original)
})
