import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

const field = (page: Page, key: string) => page.locator('#editor-' + key)
const value = async (page: Page, key: string) => (await readPersistedState(page))?.working?.[key]
async function type(input: Locator, text: string) {
  await input.fill('')
  await input.pressSequentially(text)
}

test('German age fields retain invalid punctuation and refuse a different year formed by dropping the comma', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  for (const [key, raw, starting] of [
    ['currentAge', '5,4', 55],
    ['legalRetirementAge', '6,8', 67],
    ['endAge', '9,5', 90],
  ] as const) {
    const input = field(page, key)
    await type(input, raw)
    await input.press('Enter')
    await expect(input).toHaveValue(raw)
    await expect(input).toBeFocused()
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(input).toHaveAccessibleDescription(/ganzen Jahren/)
    expect(await value(page, key)).toBe(starting)
    await expect(page.getByTestId('command-save')).toHaveCount(0)
    await page.getByTestId('editor-' + key + '-revert').click()
    await expect(input).toHaveValue(String(starting))
    await expect(input).toBeFocused()
    await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  }
  await expectNoHorizontalOverflow(page)
})

test('scientific notation and partial pasted ages cannot leave a valid prefix in the draft or saved plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = field(page, 'currentAge')
  const end = field(page, 'endAge')
  await end.fill('96')
  await end.press('Enter')
  await type(age, '5e1')
  await page.getByTestId('command-save').click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('5e1')
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  expect(await value(page, 'currentAge')).toBe(55)
  expect((await readPersistedState(page))?.storedPlan?.endAge).toBe(90)
  for (const raw of ['47 years', '4 7', '47.5', '0x2F']) {
    await age.fill(raw)
    await age.press('Enter')
    await expect(age).toHaveValue(raw)
    await expect(age).toHaveAttribute('aria-invalid', 'true')
    expect(await value(page, 'currentAge')).toBe(55)
  }
  await age.press('Escape')
  await expect(age).toHaveValue('55')
  await expect(end).toHaveValue('96')
  await age.fill('48')
  await age.press('Control+s')
  await expect.poll(async () => (await readPersistedState(page))?.storedPlan?.currentAge).toBe(48)
  await expectNoHorizontalOverflow(page)
})

test('spinbutton keys change an age by one year and respect the field limits and Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = field(page, 'currentAge')
  await expect(age).toHaveRole('spinbutton')
  await expect(age).toHaveAttribute('inputmode', 'numeric')
  await expect(age).toHaveAttribute('aria-valuemin', '16')
  await expect(age).toHaveAttribute('aria-valuemax', '100')
  await expect(age).toHaveAttribute('aria-valuenow', '55')
  await age.press('ArrowDown')
  await expect(age).toHaveValue('54')
  await expect(age).toHaveAttribute('aria-valuenow', '54')
  await expect.poll(() => value(page, 'currentAge')).toBe(54)
  await age.press('ArrowUp')
  await expect(age).toHaveValue('55')
  await age.fill('16')
  await age.press('ArrowDown')
  await expect(age).toHaveValue('16')
  await age.fill('100')
  await age.press('ArrowUp')
  await expect(age).toHaveValue('100')
  await age.press('Escape')
  await expect(age).toHaveValue('55')
  await expect.poll(() => value(page, 'currentAge')).toBe(55)
  await expectNoHorizontalOverflow(page)
})

test('setup rejects a comma or exponent in an age and lets the user correct it before proceeding', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await page.goto('/en/setup')
  await expect(page.getByTestId('wizard-live-result')).toHaveAttribute('data-success-rate', /\d/, {
    timeout: 30000,
  })
  const age = page.getByRole('spinbutton', { name: 'Current Age' })
  await expect(age).toHaveValue('55')
  await type(age, '5,4')
  await age.blur()
  await expect(age).toHaveValue('5,4')
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  await expect(age).toHaveAccessibleDescription(/whole years/)
  const next = page.getByRole('button', { name: 'Next', exact: true })
  await next.click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('5,4')
  await age.fill('5e1')
  await next.click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('5e1')
  await age.fill('54')
  await age.press('Enter')
  await expect(next).toBeEnabled()
  await next.click()
  await expect(page.locator('#currentAssets')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('a one-time income cannot be credited at an age formed by ignoring the decimal separator', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/en/setup')
  await expect(page.getByTestId('wizard-live-result')).toHaveAttribute('data-success-rate', /\d/, {
    timeout: 30000,
  })
  await expect(page.locator('#currentAge')).toHaveValue('55')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Add income', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Add income' })
  await form.getByLabel('Name', { exact: true }).fill('Payment')
  const age = form.getByLabel('Booking age', { exact: true })
  await form.getByLabel('Amount (€)', { exact: true }).fill('54000')
  await type(age, '6,7')
  await form.getByRole('button', { name: 'Add income' }).click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('6,7')
  await expect(age).toHaveAccessibleDescription(/whole years/)
  await age.fill('67')
  await age.press('ArrowUp')
  await expect(age).toHaveValue('68')
  await form.getByRole('button', { name: 'Add income' }).click()
  await expect(form).toHaveCount(0)
  const row = page.locator('[data-testid^="one-time-income-row-"]').filter({ hasText: 'Payment' })
  await expect(row).toContainText('68')
  await expect(row).toContainText('54,000')
  await expectNoHorizontalOverflow(page)
})
