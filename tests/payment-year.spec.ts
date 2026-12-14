import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'

async function scheduled(page: Page, width: number, language = 'en', years = 9) {
  await page.setViewportSize({ width, height: 820 })
  await gotoWorkspace(page, '/' + language + '/simulation')
  await openPanel(page, 'flows')
  await page.getByTestId('cashflow-add-open').click()
  const field = (part: string, k = 'new') => page.locator('[id="cashflow-' + part + '-' + k + '"]')
  await field('name').fill('Window repairs')
  await field('amount').fill('1234')
  await field('frequency').click()
  await page.getByRole('option', { name: /Once|One-off|Einmalig/i }).click()
  await field('date').selectOption('03')
  const base = Number(await field('date-year').locator('option').nth(1).getAttribute('value'))
  await field('date-year').selectOption(String(base + years))
  await expect(field('start')).toHaveValue(String(55 + years))
  await page.getByTestId('cashflow-add').click()
  const row = page.locator('tr[data-testid^="cashflow-row-"]', { hasText: 'Window repairs' })
  await expect(row).toContainText(String(base + years))
  const k = (await row.getAttribute('data-testid'))!.slice('cashflow-row-'.length)
  const edit = () => row.locator('[data-row-action="edit"]').click()
  const age = field('start', k),
    month = field('date', k),
    year = field('date-year', k)
  const item = async () =>
    ((await readPersistedState(page))?.working?.cashFlows as Array<{ id: string }>)?.find(
      (flow) => flow.id === k
    )
  await openPanel(page, 'person')
  const current = page.locator('#editor-currentAge')
  await current.fill('56')
  await current.press('Enter')
  await expect.poll(async () => (await readPersistedState(page))?.working?.currentAge).toBe(56)
  await openPanel(page, 'flows')
  return {
    base,
    row,
    k,
    age,
    month,
    year,
    item,
    edit,
    save: page.getByTestId('cashflow-save-' + k),
  }
}

test('changing current age keeps the booked age, flags the older date and lets me keep the age and month', async ({
  page,
}) => {
  const { base, row, k, age, month, year, item, edit, save } = await scheduled(page, 1194)
  await expect(row).toContainText('Age 64 · ' + (base + 8))
  await expect(row).toContainText('Recorded Mar ' + (base + 9))
  await expect.poll(item).toMatchObject({ startAge: 64, startDate: base + 9 + '-03' })
  await edit()
  const note = page.locator('[id="cashflow-date-hint-' + k + '"]')
  await expect(note).toContainText('age 64')
  await expect(year).toHaveAccessibleDescription(new RegExp(String(base + 8)))
  await expect(age).toHaveValue('64')
  await month.selectOption('08')
  await expect(age).toHaveValue('64')
  const keep = page.getByTestId('payment-keep-age')
  await expect(keep).toHaveAccessibleName(new RegExp(String(base + 8)))
  await keep.press('Enter')
  await expect(year).toBeFocused()
  await expect(year).toHaveValue(String(base + 8))
  await expect(month).toHaveValue('08')
  await expect(age).toHaveValue('64')
  await expect(keep).toHaveCount(0)
  await expect.poll(item).toMatchObject({ startAge: 64, startDate: base + 9 + '-03' })
  await save.click()
  await expect.poll(item).toMatchObject({ startAge: 64, startDate: base + 8 + '-08' })
  await expect(row).toContainText('Aug ' + (base + 8) + ' · age 64')
  await expect(row).not.toContainText('Recorded')
  await expectNoHorizontalOverflow(page)
})

test('moving a payment to its recorded year has an explicit, reversible choice on a small phone', async ({
  page,
}) => {
  const { base, row, age, month, year, item, edit, save } = await scheduled(page, 320, 'de')
  await expect(row).toContainText('Alter 64 · ' + (base + 8))
  await edit()
  const move = page.getByTestId('payment-keep-year')
  await expect(move).toHaveAccessibleName(/65/)
  for (const control of [move, page.getByTestId('payment-keep-age')]) {
    const size = await control.boundingBox()
    expect(size!.height).toBeGreaterThanOrEqual(44)
    expect(size!.width).toBeGreaterThanOrEqual(44)
  }
  await expectNoHorizontalOverflow(page)
  await move.click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('65')
  await expect(month).toHaveValue('03')
  await expect(year).toHaveValue(String(base + 9))
  await expect(move).toHaveCount(0)
  await expect.poll(item).toMatchObject({ startAge: 64, startDate: base + 9 + '-03' })
  await save.click()
  await expect.poll(item).toMatchObject({ startAge: 65, startDate: base + 9 + '-03' })
  await expect(row).toContainText(String(base + 9) + ' · Alter 65')
  await edit()
  await expect(move).toHaveCount(0)
  await expect(page.getByTestId('payment-clear-date')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})
