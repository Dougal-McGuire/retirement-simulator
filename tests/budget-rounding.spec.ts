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
  await id('withdrawal-tab-compare').tap()
  const ready = async () =>
    await expect(id('strategy-compare-table')).toHaveAttribute('aria-busy', 'false', {
      timeout: 60000,
    })
  await ready()
  await id('strategy-compare-budget').tap()
  const input = id('strategy-budget-target')
  const enter = async (text: string) => {
    await input.fill(text)
    await input.press('Enter')
    await ready()
  }
  const fixed = id('strategy-compare-table')
    .locator('tr[data-strategy="fixedReal"]')
    .getByTestId('strategy-compare-held')
  return {
    input,
    enter,
    fixed,
    ready,
    annual: id('strategy-yearly-target'),
    note: id('strategy-rounding'),
    reset: id('strategy-budget-reset'),
  }
}

test('rounding to the displayed cents explains the annual difference while leaving an untouched budget precise', async ({
  page,
}) => {
  test.slow()
  const { input, enter, fixed, ready, annual, note, reset } = await budget(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  await expect(annual).toHaveText(/62\.900\s*€ pro Jahr/)
  await expect(note).toHaveCount(0)
  await expect(fixed).toContainText('297 von 500')
  await enter('5241,67')
  await expect(annual).toHaveText(/62\.900,04\s*€ pro Jahr/)
  await expect(note).toContainText(/0,04\s*€ mehr.*62\.900\s*€/)
  await expect(input).toHaveAccessibleDescription(/0,04.*mehr.*unter einem Cent/)
  await expect(fixed).toContainText('0 von 500')
  await enter('5241,66')
  await expect(annual).toHaveText(/62\.899,92\s*€ pro Jahr/)
  await expect(note).toContainText(/0,08\s*€ weniger/)
  await expect(fixed).toContainText('297 von 500')
  await reset.tap()
  await ready()
  await expect(note).toHaveCount(0)
  await expect(input).toHaveAccessibleDescription(/ungerundet.*62\.900/)
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('the amount belongs to the confirmed test and returns on Escape, also in landscape', async ({
  page,
}) => {
  test.slow()
  const { input, enter, annual, note } = await budget(page, 'en', 320, 740)
  await enter('5241.67')
  await expect(note).toContainText('€0.04 above')
  await expect(input).toHaveAccessibleDescription(/€62,900\.04 per year.*under one cent/)
  await input.fill('4200.75')
  await expect(annual).toHaveCount(0)
  await expect(note).toHaveCount(0)
  await input.press('Escape')
  await expect(note).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(input).toHaveAccessibleDescription(/€0\.04 above/)
  await enter('4200.75')
  await expect(annual).toHaveText('€50,409 per year')
  await expect(note).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})
