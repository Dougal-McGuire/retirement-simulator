import type { Locator, Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  test,
} from './helpers/workspace'

async function openExpense(page: Page, width = 1194, language = 'en', height = 834) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, '/' + language + '/simulation')
  await openPanel(page, 'flows')
  await page.getByTestId('cashflow-add-open').click()
  await page.locator('#cashflow-name-new').fill('Window repairs')
  await page.locator('#cashflow-amount-new').fill('1234')
  const frequency = page.locator('#cashflow-frequency-new')
  await frequency.click()
  return frequency
}

async function once(page: Page) {
  await page.getByRole('option', { name: /Once|One-off|Einmalig/i }).click()
}

test('moving to the age as the frequency menu closes keeps the next keystrokes and the saved year', async ({
  page,
}) => {
  const frequency = await openExpense(page, 390)
  const age = page.locator('#cashflow-start-new')
  // Move straight to the next input as soon as the menu is gone. Its
  // deferred return to the opener must not steal the first digits.
  await frequency.evaluate((button) => {
    const observer = new MutationObserver(() => {
      if (
        button.getAttribute('aria-expanded') !== 'false' ||
        document.querySelector('[data-slot=select-content]')
      )
        return
      observer.disconnect()
      document.getElementById('cashflow-start-new')!.focus()
    })
    observer.observe(document.body, { childList: true, attributes: true, subtree: true })
  })
  await once(page)
  await expect(page.locator('#cashflow-date-new')).toBeVisible()
  await page.keyboard.type('90')
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('90')
  await page.getByTestId('cashflow-add').click()
  const row = page.locator('tr[data-testid^="cashflow-row-"]', { hasText: 'Window repairs' })
  await expect(row).toContainText('At age 90')
  await expect
    .poll(async () => (await readPersistedState(page))?.working?.cashFlows)
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Window repairs', frequency: 'once', startAge: 90 }),
      ])
    )
})

test('normal keyboard dismissal returns to the frequency, including Escape', async ({ page }) => {
  const frequency = await openExpense(page)
  await page.keyboard.press('Escape')
  await expect(frequency).toBeFocused()
  await expect(page.locator('#cashflow-date-new')).toHaveCount(0)
  await frequency.press('Enter')
  await page.getByRole('option', { name: /Once|One-off/i }).press('Enter')
  await expect(frequency).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('#cashflow-start-new')).toBeFocused()
})

test('retirement and plan end are explicit years, the optional month follows the age on a narrow phone', async ({
  page,
}) => {
  await openExpense(page, 320, 'de')
  await once(page)
  const start = page.locator('#cashflow-start-new')
  const month = page.locator('#cashflow-date-new')
  const year = page.locator('#cashflow-date-year-new')
  const base = Number(await year.locator('option').nth(1).getAttribute('value'))
  const buttons = page.getByTestId('payment-ages')
  await expect(buttons).toBeVisible()
  await expect(start).toHaveAccessibleDescription(/55/)
  const retirement = buttons.getByRole('button', { name: /Ruhestand.*60/ })
  const last = buttons.getByRole('button', { name: /Planende.*90/ })
  for (const button of [retirement, last]) {
    const rect = await button.boundingBox()
    expect(rect!.height).toBeGreaterThanOrEqual(44)
    expect(rect!.width).toBeGreaterThanOrEqual(44)
  }
  await retirement.click()
  await expect(start).toHaveValue('60')
  await expect(retirement).toHaveAttribute('aria-pressed', 'true')
  await expect(year).toHaveValue('')
  await expect(start).toHaveAccessibleDescription(/60/)
  await month.selectOption('03')
  await last.click()
  await expect(start).toHaveValue('90')
  await expect(month).toHaveValue('03')
  await expect(year).toHaveValue(String(base + 35))
  await expect(start).toHaveAccessibleDescription(/90/)
  await start.fill('9,0')
  await expect(buttons.locator('[aria-pressed="true"]')).toHaveCount(0)
  await expect(month).toHaveValue('03')
  await page.getByTestId('cashflow-add').click()
  await expect(start).toBeFocused()
  await expect(start).toHaveValue('9,0')
  await start.fill('64')
  await expect(year).toHaveValue(String(base + 9))
  await expect(month).toHaveValue('03')
  await year.selectOption(String(base + 8))
  await expect(start).toHaveValue('63')
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('cashflow-add').click()
  await expect
    .poll(async () => (await readPersistedState(page))?.working?.cashFlows)
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Window repairs',
          startAge: 63,
          startDate: String(base + 8) + '-03',
        }),
      ])
    )
})

test('a calendar entry can be removed without moving the payment or leaving the editor', async ({
  page,
}) => {
  await openExpense(page)
  await once(page)
  await page.getByTestId('cashflow-kind-income').click()
  const start = page.locator('#cashflow-start-new')
  const month = page.locator('#cashflow-date-new')
  const year = page.locator('#cashflow-date-year-new')
  const remove = page.getByTestId('payment-clear-date')
  await expect(remove).toHaveCount(0)
  await month.selectOption('09')
  await year.selectOption({ index: 13 })
  await expect(start).toHaveValue('67')
  await expect(start).toHaveAccessibleDescription('Available at the start of age 67.')
  await expect(remove).toBeVisible()
  await remove.click()
  await expect(start).toHaveValue('67')
  await expect(month).toHaveValue('')
  await expect(year).toHaveValue('')
  await expect(month).toBeFocused()
  await expect(remove).toHaveCount(0)
  await expect(start).toHaveAccessibleDescription('Available at the start of age 67.')
  await page.getByTestId('cashflow-add').click()
  await expect
    .poll(async () => (await readPersistedState(page))?.working?.cashFlows)
    .toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'Window repairs', startAge: 67 })])
    )
  const flows = (await readPersistedState(page))?.working?.cashFlows as Array<{ name: string }>
  expect(flows.find((flow) => flow.name === 'Window repairs')).not.toHaveProperty('startDate')
})

async function inColumn(control: Locator) {
  return control.evaluate((el) => {
    const region = el.closest('.ws-panel-body')!
    const { top, bottom } = region.getBoundingClientRect()
    const heading = el.closest('.ws-group')!.querySelector('.ws-group-heading')!
    const inset =
      getComputedStyle(heading).position === 'sticky' ? heading.getBoundingClientRect().height : 0
    const box = el.getBoundingClientRect()
    return box.top >= top + inset - 1 && box.bottom <= bottom + 1
  })
}

test('showing the date keeps the whole row of age shortcuts above Save when it fits', async ({
  page,
}) => {
  const frequency = await openExpense(page, 320, 'de', 780)
  await once(page)
  await expect(frequency).toBeFocused()
  await expect.poll(() => inColumn(page.getByTestId('payment-ages'))).toBe(true)
  expect(await inColumn(frequency)).toBe(true)
})

test('in landscape the correction and focus after clearing a payment date stay above Save', async ({
  page,
}) => {
  await openExpense(page, 568, 'de', 320)
  await once(page)
  const start = page.locator('#cashflow-start-new')
  const month = page.locator('#cashflow-date-new')
  await month.selectOption('03')
  await page.getByTestId('payment-ages').getByRole('button', { name: /60/ }).click()
  await start.fill('9,0')
  await page.getByTestId('cashflow-add').click()
  await expect(start).toBeFocused()
  await expect.poll(() => inColumn(page.getByTestId('cashflow-start-new-error'))).toBe(true)
  await expect(month).not.toHaveAttribute('aria-invalid', 'true')
  await start.fill('68')
  await page.getByTestId('payment-clear-date').click()
  await expect(month).toBeFocused()
  expect(await inColumn(month)).toBe(true)
})
