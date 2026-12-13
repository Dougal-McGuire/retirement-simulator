import type { Locator, Page } from '@playwright/test'
import { expect, expectNoHorizontalOverflow, readPersistedState, test } from './helpers/workspace'

test.use({ hasTouch: true })

async function setup(page: Page, locale: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto(`/${locale}/setup`)
  const preview = page.getByTestId('wizard-live-result')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/, { timeout: 30000 })
  const current = page.locator('#currentAge')
  const ageEnd = page.locator('#endAge')
  const overview = page.getByTestId('setup-overview-link')
  const dialog = page.getByTestId('setup-entries')
  const proceed = dialog.getByTestId('setup-entries-proceed')
  const edit = dialog.getByTestId('setup-entries-edit')
  const steps = page.locator('.setup-steps button')
  return { current, ageEnd, overview, dialog, edit, proceed, preview, steps }
}

async function visible(control: Locator) {
  await expect
    .poll(() =>
      control.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return [box.top + 2, box.bottom - 2].every((y) =>
          el.contains(document.elementFromPoint(box.x + box.width / 2, y))
        )
      })
    )
    .toBe(true)
}

test('skipping setup explains which values would stay and keeps earlier edits when continuing', async ({
  page,
}) => {
  test.slow()
  const { current, ageEnd, overview, dialog, edit, proceed } = await setup(page, 'en', 1194, 834)
  await current.fill('54')
  await current.press('Enter')
  await ageEnd.fill('95')
  await current.fill('12')
  // Leave directly from an invalid field, with no explicit blur.
  await overview.tap()
  await expect(dialog).toBeVisible()
  await expect(page).toHaveURL(/\/en\/setup$/)
  const row = dialog.getByTestId('setup-entry-currentAge')
  await expect(row).toContainText('Current Age')
  await expect(row).toContainText('12')
  await expect(row).toContainText('54')
  await expect(edit).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(current).toBeFocused()
  await expect(current).toHaveValue('12')
  await overview.click()
  await proceed.click()
  await expect(page).toHaveURL(/\/en\/simulation$/)
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/, {
    timeout: 60000,
  })
  const saved = await readPersistedState(page)
  expect(saved?.working).toMatchObject({ currentAge: 54, endAge: 95 })
  expect(saved?.storedPlan).toMatchObject({ currentAge: 55, endAge: 90 })
})

test('two corrections on a small phone stay separate and can be restored by touch', async ({
  page,
}) => {
  test.slow()
  const { current, ageEnd, overview, dialog, edit, preview, steps } = await setup(
    page,
    'de',
    320,
    740
  )
  await current.fill('7')
  await ageEnd.fill('999')
  await ageEnd.blur()
  await expect(preview).toHaveAttribute('data-success-rate', '')
  await expect(page.getByTestId('currentAge-revert')).toHaveAccessibleName(/55/)
  await expect(page.getByTestId('endAge-revert')).toHaveAccessibleName(/90/)
  await steps.nth(1).tap()
  await expect(current).toBeFocused()
  await expect(dialog).toHaveCount(0)
  await visible(current)
  await visible(page.getByTestId('currentAge-revert'))
  await overview.tap()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('setup-entry-currentAge')).toContainText('Aktuelles Alter')
  await expect(dialog.getByTestId('setup-entry-endAge')).toContainText('999')
  await expectNoHorizontalOverflow(page)
  await edit.tap()
  await expect(current).toBeFocused()
  await visible(current)
  await visible(page.getByTestId('currentAge-revert'))
  await page.getByTestId('currentAge-revert').tap()
  await expect(current).toBeFocused()
  await expect(current).toHaveValue('55')
  await expect(ageEnd).toHaveValue('999')
  await expect(preview).toHaveAttribute('data-success-rate', '')
  await page.getByTestId('endAge-revert').tap()
  await expect(ageEnd).toHaveValue('90')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/)
  await overview.tap()
  await expect(page).toHaveURL(/\/de\/simulation$/)
})

test('switching languages lets the user return to an unaccepted rate or continue with the last accepted one', async ({
  page,
}) => {
  test.slow()
  const { steps, dialog, edit, proceed, preview } = await setup(page, 'en', 568, 320)
  await steps.nth(1).click()
  const rate = page.locator('#annualSavingsGrowthRate')
  await rate.fill('3.25')
  await rate.press('Enter')
  await rate.fill('280')
  await rate.blur()
  await expect(rate).toHaveAttribute('aria-invalid', 'true')
  const changeLanguage = async () => {
    await page.getByTestId('setup-menu').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Deutsch', exact: true }).click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('setup-entry-annualSavingsGrowthRate')).toContainText('3.25')
    await expect(dialog.getByTestId('setup-entry-annualSavingsGrowthRate')).toContainText('280')
    await visible(edit)
    await visible(proceed)
    await expectNoHorizontalOverflow(page)
  }
  await changeLanguage()
  await edit.tap()
  await expect(rate).toBeFocused()
  await expect(rate).toHaveValue('280')
  await visible(rate)
  await visible(page.getByTestId('annualSavingsGrowthRate-revert'))
  await changeLanguage()
  await proceed.tap()
  await expect(page).toHaveURL(/\/de\/setup$/)
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  await expect(rate).toHaveValue('3,25')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/, { timeout: 30000 })
  expect((await readPersistedState(page))?.working?.annualSavingsGrowthRate).toBeCloseTo(0.0325)
})

test('an accepted value outside the typical range leaves setup without an extra decision', async ({
  page,
}) => {
  const { current, overview, dialog } = await setup(page, 'de', 390, 844)
  await current.fill('17')
  await current.blur()
  await expect(page.getByTestId('currentAge-validation-message')).toHaveAttribute('role', 'status')
  await overview.tap()
  await expect(page).toHaveURL(/\/de\/simulation$/)
  await expect(dialog).toHaveCount(0)
  expect((await readPersistedState(page))?.working?.currentAge).toBe(17)
})

test('the previous money amounts stay readable next to a long refused entry on a narrow phone', async ({
  page,
}) => {
  const { steps, overview, dialog, edit, proceed } = await setup(page, 'de', 320, 568)
  await steps.nth(1).tap()
  await page.locator('#currentAssets').fill('-1')
  const long = '1'.repeat(28)
  await page.locator('#annualSavings').fill(long)
  await page.locator('#annualSavingsGrowthRate').fill('240')
  await overview.tap()
  await expect(dialog.getByTestId('setup-entry-annualSavings')).toContainText(long)
  const previous = dialog.getByTestId('setup-entry-currentAssets').getByRole('cell').last()
  await expect(previous).toHaveText(/630\.000\s*€/)
  await expect(page.getByTestId('setup-entry-annualSavingsGrowthRate')).toContainText('240')
  await page.evaluate(() => document.fonts.ready)
  const lines = await previous.evaluate((cell) => {
    const range = document.createRange()
    range.selectNodeContents(cell)
    return range.getClientRects().length
  })
  expect(lines).toBe(1)
  await visible(edit)
  await visible(proceed)
  await expectNoHorizontalOverflow(page)
  await edit.tap()
  await expect(page.locator('#currentAssets')).toBeFocused()
  await expect(page.locator('#annualSavings')).toHaveValue(long)
})
