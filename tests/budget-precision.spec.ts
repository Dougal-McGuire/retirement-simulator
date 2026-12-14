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
  const id = (key: string) => page.getByTestId(key)
  await id('withdrawal-tab-compare').tap()
  const table = id('strategy-compare-table')
  const active = table
    .locator('tr[data-strategy="vanguardDynamic"]')
    .getByTestId('strategy-compare-held')
  const fixed = table.locator('tr[data-strategy="fixedReal"]').getByTestId('strategy-compare-held')
  const ready = () => expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await ready()
  await id('strategy-compare-budget').tap()
  const input = id('strategy-budget-target')
  const reset = id('strategy-budget-reset')
  const submit = id('strategy-budget-submit')
  return { active, fixed, ready, input, reset, submit, table }
}

test('typing the displayed cents is an exact test even on the first attempt, while Enter alone and Reset keep full precision', async ({
  page,
}) => {
  test.slow()
  const { input, submit, reset, ready, active, fixed } = await budget(page, 'de', 1194, 834)
  const original = await readPersistedState(page)
  await expect(input).toHaveValue('5.241,67')
  await expect(active).toContainText('19 von 500')
  await expect(fixed).toContainText('297 von 500')
  await submit.tap()
  await ready()
  await expect(reset).toHaveCount(0)
  await expect(fixed).toContainText('297 von 500')
  await input.fill('5241,67')
  await input.press('Enter')
  await ready()
  await expect(fixed).toContainText('0 von 500')
  await expect(active).toContainText('0 von 500')
  await expect(input).toHaveAccessibleDescription(/Nur zum Test/)
  await reset.tap()
  await ready()
  await expect(input).toHaveValue('5.241,67')
  await expect(input).toHaveAccessibleDescription(/ungerundet/)
  await expect(fixed).toContainText('297 von 500')
  await expect(active).toContainText('19 von 500')
  expect(await readPersistedState(page)).toEqual(original)
  await expectNoHorizontalOverflow(page)
})

test('the first cent test and repeating it after a different amount agree on all five rules', async ({
  page,
}) => {
  test.slow()
  const { input, submit, reset, ready, active, table } = await budget(page, 'en', 320, 740)
  const counts = () => table.getByTestId('strategy-compare-held').allTextContents()
  const initial = await counts()
  expect(initial).toHaveLength(5)
  await input.focus()
  await page.keyboard.insertText('5241.67')
  await submit.tap()
  await ready()
  await expect(active).toContainText('0 of 500')
  const first = await counts()
  expect(first).not.toEqual(initial)
  await input.fill('4200')
  await input.press('Enter')
  await ready()
  await input.fill('5241.67')
  await input.press('Enter')
  await ready()
  expect(await counts()).toEqual(first)
  await reset.tap()
  await ready()
  await expect(input).toHaveAccessibleDescription(/unrounded/i)
  expect(await counts()).toEqual(initial)
  await expectNoHorizontalOverflow(page)
})
