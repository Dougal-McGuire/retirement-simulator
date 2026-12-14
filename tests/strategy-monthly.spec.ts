import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  test,
} from './helpers/workspace'

test.use({ hasTouch: true })

async function openRules(page: Page, locale = 'en') {
  await gotoWorkspace(page, `/${locale}/simulation#withdrawal`)
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  const ready = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  const age = page.getByTestId('strategy-compare-age')
  const row = (rule: string) => table.locator(`tr[data-strategy="${rule}"]`)
  const dialog = page.getByTestId('strategy-inspector')
  const plot = dialog.getByTestId('strategy-difference-plot')
  await ready()
  return { table, ready, age, row, dialog, plot }
}

test('monthly changes stay beside their amounts and give direct access to the matching rule', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, row, age, dialog, plot } = await openRules(page, 'de')
  const before = await readPersistedState(page)
  const alternative = row('fixedReal').getByTestId('strategy-compare-monthly')
  const monthly = alternative.getByRole('button')
  await expect(table).toBeInViewport({ ratio: 0.999 })
  const space = await alternative.evaluate((cell) => {
    const amount = cell.querySelector('strong')!.getBoundingClientRect()
    const change = cell.querySelector('small')!.getBoundingClientRect()
    return Math.max(amount.left - change.right, change.left - amount.right)
  })
  expect(space).toBeGreaterThan(0)
  expect(space).toBeLessThanOrEqual(10)
  await expect(table.getByRole('button', { name: /Monatsausgaben.*vergleichen/ })).toHaveCount(4)
  await expect(
    row('vanguardDynamic').getByTestId('strategy-compare-monthly').getByRole('button')
  ).toHaveCount(0)
  await expect(monthly).toHaveAccessibleName(
    /Monatsausgaben.*Feste Kaufkraft.*5\.242.*Differenz.*P10 bis P90/
  )
  await expect(monthly).toHaveAttribute('aria-haspopup', 'dialog')
  expect((await monthly.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const amount = await monthly.locator('strong').innerText()
  await monthly.press('Enter')
  await expect(dialog.getByTestId('strategy-alternative')).toHaveValue('fixedReal')
  await expect(dialog.getByTestId('strategy-preview-amount')).toHaveText(amount)
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  const last = await dialog.getByTestId('strategy-preview-amount').innerText()
  await page.keyboard.press('Escape')
  await expect(monthly).toBeFocused()
  await expect(age).toHaveValue('90')
  await expect(monthly.locator('strong')).toHaveText(last)
  expect(await readPersistedState(page)).toEqual(before)
})

test('monthly values open the selected age from the table and trends on a phone', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 740 })
  const { table, row, age, dialog, plot } = await openRules(page)
  await age.selectOption('73')
  const cell = row('guytonKlinger').getByTestId('strategy-compare-monthly')
  const entry = cell.getByRole('button')
  await expect(entry).toHaveAccessibleName(/monthly spending.*Guyton-Klinger/i)
  const figure = await cell.locator('strong').innerText()
  const checkAge = async () => {
    await expect(plot).toHaveAttribute('aria-valuenow', '73')
    await expect(dialog.getByTestId('strategy-preview-amount')).toHaveText(figure)
  }
  await cell.locator('strong').tap()
  await checkAge()
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  await page.getByTestId('strategy-compare-history').tap()
  await page.setViewportSize({ width: 320, height: 668 })
  await expect(entry).toBeVisible()
  expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await entry.tap()
  await checkAge()
  await dialog.getByTestId('strategy-apply-selection').tap()
  await expect(table.locator('tr[data-active]')).toHaveAttribute('data-strategy', 'guytonKlinger')
  await expect(
    row('guytonKlinger').getByTestId('strategy-compare-apply-guytonKlinger')
  ).toBeFocused()
  await expect(entry).toHaveCount(0)
  await expect(age).toHaveValue('73')
  await expectNoHorizontalOverflow(page)
})

test('a budget gap shows the same cents in the table and details, even below one cent', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, ready, row } = await openRules(page, 'de')
  const fixed = row('fixedReal')
  const current = table.locator('tr[data-active]')
  const original = await readPersistedState(page)
  await page.getByTestId('strategy-compare-budget').click()
  const input = page.getByTestId('strategy-budget-target')
  const check = async (target: string, row: typeof fixed, euros: RegExp) => {
    await input.fill(target)
    await input.press('Enter')
    await ready()
    const result = row.getByTestId('strategy-compare-gap')
    await expect(result).toContainText(euros)
    const gap = (await result.innerText()).trim()
    await row.getByTestId('strategy-compare-held').getByRole('button').click()
    const misses = page.getByTestId('breakdown-misses')
    await expect(misses.locator('dd').first()).toHaveText(gap)
  }
  await check('4200,75', current, /578,97\s*€/)
  await page.keyboard.press('Escape')
  // Entering an exact cent after a different test is distinct from resetting
  // to the unrounded plan (€5,241.666…).
  await check('5241,67', fixed, /<0,01\s*€/)
  await expect(page.getByTestId('breakdown-misses')).toContainText(/ungerundet/)
  await page.getByTestId('breakdown-views').getByRole('radio').last().click()
  await page.getByTestId('breakdown-age').selectOption('60')
  await expect(page.getByTestId('breakdown-amount')).toHaveText(/<0,01\s*€/)
  await expect(page.getByTestId('budget-years')).toContainText(/ungerundet/)
  await page.keyboard.press('Escape')
  await page.getByTestId('strategy-budget-reset').click()
  await ready()
  await expect(fixed.getByTestId('strategy-compare-held').locator('strong')).not.toHaveText(
    /^0\s*%/
  )
  await expect(table).toBeVisible()
  expect(await readPersistedState(page)).toEqual(original)
})

test('the tapped measure comes first and is readable without scrolling in phone landscape', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  const { table, dialog } = await openRules(page, 'de')
  const monthly = table.getByTestId('strategy-monthly-fixedReal')
  const success = table.getByTestId('strategy-inspect-fixedReal')
  await monthly.tap()
  const amount = dialog.getByTestId('strategy-preview-amount')
  const rate = dialog.getByTestId('strategy-preview-rate')
  await expect(amount).toBeInViewport({ ratio: 1 })
  expect((await amount.boundingBox())!.y).toBeLessThan((await rate.boundingBox())!.y)
  await expect(dialog.getByTestId('strategy-age')).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 480, height: 320 })
  await expect(amount).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(monthly).toBeFocused()
  await success.tap()
  await expect(rate).toBeInViewport({ ratio: 1 })
  expect((await rate.boundingBox())!.y).toBeLessThan((await amount.boundingBox())!.y)
  await page.keyboard.press('Escape')
  await expect(success).toBeFocused()
  await expectNoHorizontalOverflow(page)
})

test('changing age in the dialog returns to the same visible value after the rules reorder', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  const { table, age, dialog } = await openRules(page, 'de')
  await table.getByTestId('strategy-sort-monthly').tap()
  await age.selectOption('60')
  const monthly = table.getByTestId('strategy-monthly-lifecycleDynamic')
  for (const year of ['90', '60']) {
    await monthly.tap()
    await dialog.getByTestId('strategy-age').selectOption(year)
    await page.keyboard.press('Escape')
    await expect(monthly).toBeFocused()
    await expect(age).toHaveValue(year)
    await expect
      .poll(() =>
        monthly.evaluate((button) => {
          const box = button.getBoundingClientRect()
          const x = box.x + box.width / 2
          return [box.top + 2, box.bottom - 2].every((y) =>
            button.contains(document.elementFromPoint(x, y))
          )
        })
      )
      .toBe(true)
  }
})

test('closing details respects focus already moved to a new budget entry', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  const { table, ready, row } = await openRules(page, 'de')
  await page.getByTestId('strategy-compare-budget').click()
  const input = page.getByTestId('strategy-budget-target')
  const gap = row('fixedReal').getByTestId('strategy-compare-gap')
  await input.fill('4200,75')
  await input.press('Enter')
  await ready()
  await expect(gap).toContainText(/2\.148,67\s*€/)
  const trigger = table
    .locator('tr[data-active]')
    .getByTestId('strategy-compare-held')
    .getByRole('button')
  const dialog = page.getByTestId('strategy-breakdown')
  await trigger.click()
  await expect(dialog).toBeVisible()
  // Move into the next field as soon as the dialog leaves. This tests the
  // same ordering on slow and fast machines without relying on a delay.
  await dialog.evaluate((node) => {
    const next = document.querySelector<HTMLInputElement>('#strategy-budget-target')!
    const observer = new MutationObserver(() => {
      if (node.isConnected) return
      observer.disconnect()
      next.focus()
    })
    observer.observe(document.body, { subtree: true, childList: true })
  })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(input).toBeFocused()
  await page.keyboard.insertText('5241,67')
  await expect(input).toHaveValue('5.241,67')
  await page.keyboard.press('Enter')
  await ready()
  await expect(gap).toContainText(/<0,01\s*€/)
  await expect(dialog).toHaveCount(0)
  await expect(input).toBeFocused()

  // Without another focus destination the details link gets focus back.
  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})
