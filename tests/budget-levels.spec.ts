import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function budget(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#withdrawal`)
  const id = (k: string) => page.getByTestId(k)
  await id('withdrawal-tab-compare').click()
  const table = id('strategy-compare-table')
  const ready = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await ready()
  await id('strategy-compare-budget').tap()
  const open = id('strategy-find-budget'),
    dialog = id('budget-levels')
  const input = id('strategy-budget-target')
  const option = id('budget-share')
  const held = table
    .locator('tr[data-strategy="vanguardDynamic"]')
    .getByTestId('strategy-compare-held')
  const active = id('level-vanguardDynamic')
  await expect(open).toBeVisible()
  return { id, open, dialog, input, option, held, active, ready }
}

test('find an observed budget in whole cents and test it across all rules without changing the plan', async ({
  page,
}) => {
  const { id, open, dialog, option, held, input, active, ready } = await budget(
    page,
    'de',
    1194,
    834
  )
  const before = await readPersistedState(page)
  const original = await input.inputValue()
  await open.tap()
  await expect(dialog).toBeVisible()
  await expect(option).toHaveValue('90')
  await expect(dialog.locator('tbody tr')).toHaveCount(5)
  await expect(active).toContainText(/2\.452,49\s€/)
  await expect(active).toContainText('456 von 500')
  await expect(id('level-fixedReal')).toContainText(/1\.688,68\s€/)
  await option.selectOption('95')
  await expect(active).toContainText(/1\.786,66\s€/)
  await expect(active).toContainText('475 von 500')
  await option.selectOption('90')
  await active.getByRole('button').tap()
  await expect(dialog).toHaveCount(0)
  await expect(input).toHaveValue('2.452,49')
  await expect(id('strategy-budget-submit')).toBeFocused()
  await ready()
  await expect(held).toContainText('456 von 500')
  await input.fill('2452,5')
  await input.press('Enter')
  await ready()
  await expect(held).toContainText('448 von 500')
  await id('strategy-budget-reset').tap()
  await ready()
  await expect(input).toHaveValue(original)
  expect(await readPersistedState(page)).toEqual(before)
})

test('unfinished budgets stay intact when inspecting the path thresholds on a small screen', async ({
  page,
}) => {
  const { open, dialog, input, active, option, id } = await budget(page, 'en', 320, 740)
  await input.fill('3200.5')
  const pending = await input.inputValue()
  await open.tap()
  await expect(dialog).toBeVisible()
  await option.selectOption('100')
  await expect(active).toContainText('€1,593.03')
  await expect(active).toContainText('500 of 500')
  await expect(dialog.locator('tbody button')).toHaveCount(0)
  await expect(id('level-pending')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  await expect(input).toHaveValue(pending)
  await input.press('Escape')
  await open.tap()
  await option.selectOption('50')
  await expect(id('level-fixedReal')).toContainText('€5,241.66')
  await expect(id('level-fixedReal')).toContainText('297 of 500')
  await expect(dialog.locator('tbody button')).toHaveCount(5)
  await expectNoHorizontalOverflow(page)
})

test('a compact budget row keeps the path count intact with its strategy and a full-size amount button', async ({
  page,
}) => {
  const { open, dialog, active, option } = await budget(page, 'de', 320, 780)
  await open.tap()
  await expect(dialog.getByRole('columnheader', { name: 'Gedeckt in' })).toHaveCount(1)
  const count = active.getByRole('cell').first()
  await expect(count).toHaveText('456 von 500')
  const oneLine = async () =>
    expect(
      await count.evaluate((cell) => {
        const range = document.createRange()
        range.selectNodeContents(cell)
        return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size
      })
    ).toBe(1)
  await oneLine()
  const amount = active.getByRole('button')
  const bounds = await amount.boundingBox()
  expect(bounds?.height).toBeGreaterThanOrEqual(44)
  expect(bounds?.width).toBeGreaterThanOrEqual(80)
  const strategy = active.getByRole('rowheader')
  expect((await count.boundingBox())!.x).toBeCloseTo((await strategy.boundingBox())!.x, 0)
  await option.selectOption('100')
  await oneLine()
  await expectNoHorizontalOverflow(page)
  await page.setViewportSize({ width: 1194, height: 834 })
  const size = (n: typeof amount) =>
    n.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))
  // The new viewport can arrive before WebKit has applied its media queries.
  await expect.poll(() => size(amount)).toBeGreaterThanOrEqual(16)
  await expect.poll(() => size(strategy)).toBeGreaterThanOrEqual(14)
  await oneLine()
  await expectNoHorizontalOverflow(page)
})

test('a zero threshold never presents every path as covering a positive amount', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const snapshot = JSON.parse(localStorage.getItem(key)!)
    for (const params of [snapshot.state.params, snapshot.state.plans[0].params]) {
      params.currentAssets = 0
      params.annualSavings = 0
    }
    localStorage.setItem(key, JSON.stringify(snapshot))
  })
  await page.reload()
  const id = (k: string) => page.getByTestId(k)
  await id('withdrawal-tab-compare').click()
  const table = id('strategy-compare-table')
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await id('strategy-compare-budget').tap()
  await id('strategy-find-budget').tap()
  const body = id('budget-levels').locator('tbody')
  await expect(body.locator('tr')).toHaveCount(5)
  await expect(body.locator('button')).toHaveCount(0)
  await expect(body).toContainText('Kein positiver Betrag')
  await expect(body).not.toContainText('500 von 500')
  await expectNoHorizontalOverflow(page)
})
