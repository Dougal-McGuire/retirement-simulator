import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function ledger(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#cashflow`)
  const id = (key: string) => page.getByTestId(key)
  const year = id('cashflow-year-select')
  const note = id('cashflow-gap')
  const amount = id('cashflow-gap-month')
  const summary = id('cashflow-sankey-summary')
  const count = id('cashflow-gap-count')
  await expect(year).toHaveValue('60')
  await year.selectOption('68')
  await expect(note).toBeVisible()
  return { id, year, note, amount, summary, count }
}

test('the yearly mean and affected monthly gap use different populations and follow the same euro setting', async ({
  page,
}) => {
  const { id, note, year, amount, summary, count } = await ledger(page, 'de', 1194, 834)
  const saved = await readPersistedState(page)
  await expect(summary).toContainText(/80\s€.*im Mittel/)
  await expect(count).toContainText('2 von 500')
  await expect(amount).toHaveText(/1\.661,03\s€/)
  const trigger = note.locator('summary')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(note).toHaveAttribute('open', '')
  await expect(note.locator('p')).toContainText(/mehr als 1\s%/)
  await expect(note.locator('p')).toContainText(/500/)
  await expect(note.locator('p')).toContainText(/12/)
  await id('display-toggle').getByRole('radio').last().click()
  await expect(summary).toContainText(/57\s€.*im Mittel/)
  await expect(amount).toHaveText(/1\.178,69\s€/)
  await expect(count).toContainText('2 von 500')
  await expect(note).toHaveAttribute('open', '')
  await id('cashflow-bars').press('ArrowRight')
  await expect(year).toHaveValue('69')
  await expect(count).toContainText('3 von 500')
  await expect(amount).toHaveText(/1\.009,66\s€/)
  await expect(note).toHaveAttribute('open', '')
  await trigger.press('Space')
  await expect(note).not.toHaveAttribute('open', '')
  expect(await readPersistedState(page)).toEqual(saved)
})

test('the affected amount is for one age only, including the last year on a narrow phone', async ({
  page,
}) => {
  const { id, note, year, amount, summary, count } = await ledger(page, 'en', 320, 740)
  await expect(summary).toContainText(/€80.*on average/)
  await expect(count).toContainText('2 of 500')
  const trigger = note.locator('summary')
  await trigger.tap()
  await expect(note.locator('p')).toBeVisible()
  await expect(note.locator('p')).toContainText(/more than 1%/)
  await expectNoHorizontalOverflow(page)
  await year.selectOption('65')
  await expect(note).toHaveCount(0)
  await year.selectOption('66')
  await expect(count).toHaveText(/1 of 500/)
  await expect(amount).toHaveText(/€374\.93/)
  await id('cashflow-sum').tap()
  await expect(note).toHaveCount(0)
  await expect(id('cashflow-sum-heading')).toBeVisible()
  await year.selectOption('90')
  await expect(count).toHaveText(/45 of 500/)
  await expect(amount).toHaveText(/€2,577\.08/)
  expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expectNoHorizontalOverflow(page)
})
