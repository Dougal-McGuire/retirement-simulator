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
  const target = id('strategy-budget-target')
  const adopt = id('strategy-budget-adopt')
  const language = async (to: 'de' | 'en') => {
    await id('dashboard-tools').click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: to === 'de' ? 'Deutsch' : 'English', exact: true })
      .click()
    await expect(page).toHaveURL(new RegExp('/' + to + '/simulation#withdrawal$'))
    await expect(target).toBeVisible()
    await ready()
  }
  const before = await readPersistedState(page)
  await target.fill(lang === 'de' ? '4200,75' : '4200.75')
  await target.press('Enter')
  await ready()
  await expect(adopt).toBeVisible()
  return { id, before, ready, target, adopt, language }
}

test('the language switch keeps the last budget test apart from a new amount with cents', async ({
  page,
}) => {
  test.slow()
  const { id, before, target, adopt, language, ready } = await budget(page, 'de', 1194, 834)
  await target.fill('4950,50')
  await expect(adopt).toBeHidden()
  await language('en')
  await expect(target).toHaveValue('4,950.50')
  await expect(target).toHaveAccessibleDescription(/Not tested.*4,200\.75/)
  await expect(adopt).toBeHidden()
  await id('strategy-compare-budget').tap()
  await expect(id('strategy-overview-target')).toContainText('4,200.75')
  await id('strategy-compare-budget').tap()
  await expect(target).toHaveValue('4,950.50')
  await target.press('Enter')
  await ready()
  await expect(adopt).toContainText('4,950.5')
  await target.fill('4500.')
  await language('de')
  await expect(target).toHaveValue('4.500,')
  await expect(adopt).toBeHidden()
  await target.press('Escape')
  await expect(target).toHaveValue('4.950,5')
  await expect(adopt).toContainText('4.950,5')
  expect(await readPersistedState(page)).toEqual(before)
})

test('an extra decimal is never accepted as thousands in another language', async ({ page }) => {
  test.slow()
  const { id, target, adopt, language, before } = await budget(page, 'en', 320, 740)
  await target.fill('4.200')
  await target.press('Enter')
  await expect(target).toHaveAttribute('aria-invalid', 'true')
  await language('de')
  await expect(target).toHaveValue('4.200')
  await expect(target).toHaveAttribute('aria-invalid', 'true')
  await expect(target).toHaveAccessibleDescription(/Dezimalzeichen.*4\.200,75/)
  await target.press('Enter')
  await expect(target).toHaveAttribute('aria-invalid', 'true')
  await expect(adopt).toBeHidden()
  await expectNoHorizontalOverflow(page)
  await id('strategy-budget-reset').tap()
  await expect(target).toHaveValue('4.200,75')
  await expect(adopt).toContainText('4.200,75')
  await target.fill('4,200')
  await language('en')
  await expect(target).toHaveValue('4,200')
  await target.press('Enter')
  await expect(target).toHaveAttribute('aria-invalid', 'true')
  await expect(target).toHaveAccessibleDescription(/decimal separator.*4,200\.75/)
  await expect(adopt).toBeHidden()
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
})
