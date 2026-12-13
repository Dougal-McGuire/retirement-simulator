import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { inspectPdf } from '../src/lib/pdf-generator/testing/pdfText'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  openSection,
  readPersistedState,
  test,
} from './helpers/workspace'

async function minimum(page: Page, value: string) {
  await openPanel(page, 'rule')
  const field = page.locator('#planner-lifestyleFloorMonthlyReal')
  await field.fill(value)
  await field.blur()
  await expect
    .poll(async () => (await readPersistedState(page))?.working?.lifestyleFloorMonthlyReal)
    .toBe(Number(value.replace(',', '.')))
}

async function rates(page: Page, decimal: string) {
  await openPanel(page, 'rule')
  for (const [key, value] of [
    ['dsWithdrawalRate', '4.01'],
    ['dsCeilingRate', '8.03'],
    ['dsFloorRate', '-2.53'],
  ]) {
    const field = page.locator('#planner-' + key + '-input')
    await field.fill(value.replace('.', decimal))
    await field.press('Enter')
  }
  await openPanel(page, 'market')
  const roi = page.locator('#editor-averageROI-input')
  await roi.fill('7' + decimal + '04')
  await roi.press('Enter')
  await expect
    .poll(async () => (await readPersistedState(page))?.working?.averageROI)
    .toBeCloseTo(0.0704, 8)
}

test('the German minimum keeps cents in shortfall details and in the quick list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await minimum(page, '4200,75')
  const details = page.getByTestId('shortfall-details')
  await details.locator('summary').click()
  await expect.soft(details).toContainText('4.200,75', { timeout: 15000 })
  await openSection(page, 'withdrawal')
  await page.getByTestId('change-menu-trigger').click()
  await expect(page.getByTestId('change-menu').getByTestId('change-chip')).toContainText('4.200,75')
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  await page.getByTestId('bar-dirty').click()
  await expect(page.getByTestId('draft-review')).toContainText('4.200,75')
})

test('the differences filter cannot hide cent-only changes or rates between displayed tenths', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await minimum(page, '4200.71')
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await duplicateActivePlan(page)
  await minimum(page, '4200.74')
  await rates(page, '.')
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  await view.getByTestId('compare-filter').click()
  const inputs = view.getByTestId('compare-inputs')
  await expect.soft(inputs).toContainText('4,200.71')
  await expect.soft(inputs).toContainText('4,200.74')
  await expect.soft(inputs).toContainText('7.04%')
  await expect(inputs).toContainText('4.01%')
  for (const width of [1194, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await expectNoHorizontalOverflow(page)
  }
})

test('the exported assumptions match the entered minimum and guardrails on the page', async ({
  page,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await minimum(page, '4200,75')
  await rates(page, ',')
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  const details = page.getByTestId('shortfall-details')
  await details.locator('summary').click()
  const living = details.locator('[aria-labelledby="lifestyle-shortfall-heading"]')
  await expect(living).toContainText('4.200,75')
  const funding = (await details.locator('summary').innerText()).match(/(\d+) von (\d+)/)!
  const minimumCount = (await living.innerText()).match(/(\d+) von (\d+)/)!
  const fullyFunded = (await living.innerText()).match(/Davon hatten (\d+)/)!
  const monthlyGap = (
    await living.getByTestId('gap-typical').locator('dd').nth(1).innerText()
  ).replace(/\s+/g, ' ')
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    page.getByTestId('bar-report').getByTestId('generate-report').click(),
  ])
  const report = inspectPdf(await readFile((await file.path())!))
  expect(report.pageCount).toBe(8)
  for (const amount of ['4.200,75 €', '7,04 %', '4,01 %', '8,03 %', '-2,53 %'])
    expect(report.text.includes(amount), amount).toBe(true)
  const pageFour = report.pages[3].replace(/\s+/g, ' ')
  expect(pageFour).toContain('Deckung bis Alter 90')
  expect(pageFour).toContain(
    'Ausgaben gedeckt ' + (Number(funding[2]) - Number(funding[1])) + ' von ' + funding[2]
  )
  expect(pageFour).toContain(
    'Monatsminimum erreicht ' +
      (Number(minimumCount[2]) - Number(minimumCount[1])) +
      ' von ' +
      minimumCount[2]
  )
  expect(pageFour).toContain('In ' + fullyFunded[1] + ' Verläufen')
  expect(pageFour).toContain(monthlyGap + ' in heutigen Euro')
})

test('a one-euro change to an annual expense is visible in the equivalent monthly budget', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const panel = await openPanel(page, 'flows')
  const row = panel.getByTestId('cashflow-row-vacations')
  await row.getByRole('button', { name: /amount.*Vacations/i }).click()
  const amount = row.getByRole('textbox', { name: /Vacations/i })
  await amount.fill('12001')
  await amount.press('Enter')
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  await view.getByTestId('compare-filter').click()
  const inputs = view.getByTestId('compare-inputs')
  await expect(inputs).toContainText('5,241.75')
  await expect(inputs).toContainText('5,241.67')
  await expectNoHorizontalOverflow(page)
})
