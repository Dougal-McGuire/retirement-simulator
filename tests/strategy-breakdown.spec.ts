import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  openSection,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'

async function openBreakdown(page: Page) {
  await openSection(page, 'withdrawal')
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  const ready = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await ready()
  const current = table.locator('tr[data-active]')
  const entry = current.getByTestId('strategy-compare-held').getByRole('button')
  const dialog = page.getByTestId('strategy-breakdown')
  const details = dialog.getByTestId('breakdown-counts')
  const rule = dialog.getByRole('combobox')
  const figures = () => details.locator('td').allTextContents()
  const budget = page.getByTestId('strategy-budget-target')
  const action = dialog.getByTestId('breakdown-change')
  return { table, ready, current, entry, dialog, rule, figures, budget, action }
}

test('the German example explains the whole gap between 92.6% and 5.6% without applying a rule', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await nudgeLever(page)
  const { table, entry, dialog, rule, figures } = await openBreakdown(page)
  const before = await readPersistedState(page)
  await expect(table.locator('button[data-testid^="strategy-breakdown-"]')).toHaveCount(5)
  await expect(entry).toHaveAccessibleName(/5,6.*28 von 500/)
  await entry.press('Enter')
  await expect(dialog.getByRole('heading').first()).toBeFocused()
  await expect(rule).toHaveValue('vanguardDynamic')
  await expect(dialog.getByTestId('breakdown-status')).toContainText('Aktiv in deinem Plan')
  await expect(dialog.getByTestId('breakdown-success')).toContainText('92,6')
  await expect(dialog.getByTestId('breakdown-budget')).toContainText('5,6')
  await expect(dialog.getByTestId('breakdown-explanation')).toContainText('435')
  await expect(dialog).toContainText('5.241,67')
  await expect(dialog).toContainText('392,26')
  await expect(dialog).toContainText('62')
  await expect(dialog).toContainText('16')
  expect(await figures()).toEqual(['28', '435', '463', '0', '37', '37', '28', '472', '500'])
  await rule.selectOption('fixedReal')
  await expect(dialog.getByTestId('breakdown-status')).toContainText('Vorschau')
  await expect(dialog.getByTestId('breakdown-success')).toContainText('67,6')
  await expect(dialog.getByTestId('breakdown-budget')).toContainText('67,6')
  expect(await figures()).toEqual(['338', '0', '338', '0', '162', '162', '338', '162', '500'])
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('a budget jump reveals the exact test, keeps an unfinished replacement and never adopts it', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 680 })
  await gotoWorkspace(page)
  const { table, dialog, budget, action, ready } = await openBreakdown(page)
  const sort = table.getByTestId('strategy-order')
  await sort.selectOption('held:descending')
  const row = table.getByTestId('strategy-breakdown-fixedReal')
  await row.click()
  await expect(dialog.getByRole('combobox')).toHaveValue('fixedReal')
  await expect(action).toBeInViewport({ ratio: 0.99 })
  await expectNoHorizontalOverflow(page)
  await action.click()
  await expect(dialog).toHaveCount(0)
  await expect(budget).toBeFocused()
  await expect(budget).toHaveValue('5,241.67')
  await expect(budget).toBeInViewport({ ratio: 0.99 })
  await expect(sort).toHaveValue('held:descending')
  await budget.fill('4200.75')
  await budget.press('Enter')
  await ready()
  await budget.fill('4,2')
  // The field normalizes a comma to the English decimal mark as you type.
  await expect(budget).toHaveValue('4.2')
  await row.click()
  await expect(dialog.getByTestId('breakdown-target')).toContainText('4,200.75')
  await expect(dialog.getByTestId('breakdown-pending')).toBeVisible()
  await action.click()
  await expect(budget).toBeFocused()
  await expect(budget).toHaveValue('4.2')
  await expect(table.getByTestId('strategy-budget-adopt')).toHaveCount(0)
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('the legacy goal reduces successes independently of either spending test', async ({
  page,
}) => {
  test.slow()
  await page.goto('/en')
  await page.getByTestId('landing-demo').click()
  await page.getByTestId('explore-example-plan').first().click()
  await waitForResults(page)
  const { entry, dialog, figures } = await openBreakdown(page)
  await entry.click()
  const counts = (await figures()).map(Number)
  const successful = 407
  expect(counts[2]).toBeGreaterThan(successful)
  await expect(dialog.getByTestId('breakdown-success')).toContainText('81.4%')
  const legacy = dialog.getByTestId('breakdown-legacy')
  await expect(legacy).toContainText(String(counts[2] - successful))
  await expect(legacy).toContainText('€150,000')
})

test('historical years keep their own denominator and no typical miss is invented when every budget holds', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await openPanel(page, 'savings')
  const amount = page.locator('#editor-currentAssets')
  await amount.fill('25000000')
  await amount.blur()
  const { table, dialog, figures } = await openBreakdown(page)
  await table.getByTestId('strategy-breakdown-fixedReal').click()
  expect(await figures()).toEqual(['125', '0', '125', '0', '0', '0', '125', '0', '125'])
  await expect(dialog.getByTestId('breakdown-budget')).toContainText('100%')
  await expect(dialog.getByTestId('breakdown-misses')).toHaveCount(0)
  await expect(dialog.getByTestId('breakdown-legacy')).toHaveCount(0)
  await expect(dialog.getByTestId('breakdown-explanation')).toContainText('125')
})

test.describe('Touch', () => {
  test.use({ hasTouch: true })
  test('the original trigger still works in landscape and the details never apply the chosen rule', async ({
    page,
  }) => {
    test.slow()
    await page.setViewportSize({ width: 568, height: 320 })
    await gotoWorkspace(page, '/de/simulation')
    const { entry, dialog, current, rule, action } = await openBreakdown(page)
    await entry.tap()
    await expect(action).toBeInViewport({ ratio: 0.99 })
    await rule.selectOption('lifecycleDynamic')
    await expect(dialog.getByTestId('breakdown-explanation')).toContainText('444')
    await page.setViewportSize({ width: 320, height: 568 })
    await expect(action).toBeInViewport({ ratio: 0.99 })
    // A wrapping digit still fits in the document but changes how a count
    // such as 455 reads. Check the actual lines of text in the cells.
    const counts = dialog.getByTestId('breakdown-counts')
    await expect
      .poll(() =>
        counts.locator('td').evaluateAll((cells) =>
          cells
            .filter((cell) => {
              const text = document.createRange()
              text.selectNodeContents(cell)
              return text.getClientRects().length !== 1
            })
            .map((cell) => cell.textContent)
        )
      )
      .toEqual([])
    await expectNoHorizontalOverflow(page)
    await dialog.getByTestId('breakdown-close').tap()
    await expect(entry).toBeFocused()
    await expect(entry).toBeInViewport()
    await expect(current).toHaveAttribute('data-strategy', 'vanguardDynamic')
  })
})
