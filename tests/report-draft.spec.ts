import { readFile } from 'node:fs/promises'
import type { Locator, Page } from '@playwright/test'
import { inspectPdf } from '../src/lib/pdf-generator/testing/pdfText'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  test,
} from './helpers/workspace'

const row = (page: Page) => page.getByTestId('cashflow-row-food')
const amount = (page: Page) => page.locator('#cashflow-amount-food')
const pdf = (page: Page) => page.getByTestId('bar-report').getByTestId('generate-report')
const decision = (page: Page) => page.getByTestId('report-pending')
const apply = (page: Page) => page.getByTestId('report-apply')

async function expectTabletChoices(page: Page) {
  const choices = decision(page).getByRole('button')
  await expect(choices).toHaveCount(3)
  const rows = await choices.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().top)
  )
  expect(new Set(rows).size).toBe(1)
}

async function openFood(page: Page, value: string) {
  await openPanel(page, 'flows')
  await row(page).locator('[data-row-action=edit]').click()
  await page.locator('#cashflow-name-food').fill('Reisekasse')
  await amount(page).fill(value)
  await expect(page.getByTestId('bar-pending-flow')).toBeVisible()
}

async function exportReport(page: Page, button: Locator) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    button.click(),
  ])
  return {
    ...inspectPdf(await readFile((await file.path())!)),
    name: file.suggestedFilename(),
  }
}

test('PDF includes the open item on request, recalculates the draft and keeps the saved plan', async ({
  page,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openFood(page, '812')
  await pdf(page).click()
  await expect(decision(page)).toBeVisible()
  await expect(decision(page)).toContainText('Reisekasse')
  await expectTabletChoices(page)
  await expectNoHorizontalOverflow(page)
  const report = await exportReport(page, apply(page))
  expect(report.name).toMatch(/-entwurf-\d{4}-\d{2}-\d{2}\.pdf$/)
  expect(report.text).toContain('Entwurf · ungespeicherte Änderungen')
  expect(report.text).toContain('Reisekasse monatlich 812 €')
  expect(report.text).toContain('58.244 €')
  expect(report.text).not.toContain('Lebensmittel monatlich 1.200 €')
  await expect(amount(page)).toHaveCount(0)
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      draft: {
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 812 })]),
      },
      storedPlan: {
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 1200 })]),
      },
    })
})

test('PDF can keep the on-screen result without discarding the local item', async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  await openFood(page, '815')
  await pdf(page).click()
  await expect(decision(page)).toBeVisible()
  await expectTabletChoices(page)
  await page.keyboard.press('Escape')
  await expect(decision(page)).toHaveCount(0)
  await expect(amount(page)).toHaveValue('815')
  await pdf(page).click()
  const report = await exportReport(page, page.getByTestId('report-current'))
  expect(report.name).not.toContain('-draft')
  expect(report.text).toContain('62,900')
  expect(report.text).not.toContain('Reisekasse')
  await expect(amount(page)).toHaveValue('815')
  await expect(page.getByTestId('bar-pending-flow')).toBeVisible()
  await expect.poll(() => readPersistedState(page)).toMatchObject({ draft: null })
})

test('an invalid item stops phone export and shows the field outside the menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await openFood(page, '0')
  await page.getByTestId('section-link-result').click()
  await page.getByTestId('dashboard-tools').click()
  await page.getByRole('dialog').getByTestId('generate-report').click()
  await expect(decision(page)).toBeVisible()
  await expect(apply(page)).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
  await apply(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(amount(page)).toBeFocused()
  await expect(amount(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(amount(page)).toBeInViewport({ ratio: 1 })
  await expect(page.getByTestId('bar-pending-flow')).toBeVisible()
  await expect.poll(() => readPersistedState(page)).toMatchObject({ draft: null })
})

test('PDF validates a focused quick amount and exports the corrected figure', async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  await row(page)
    .getByRole('button', { name: /Change amount/ })
    .click()
  const input = row(page).getByRole('textbox')
  await input.fill('0')
  if (test.info().project.use.hasTouch) await pdf(page).tap()
  else await pdf(page).click()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toBeFocused()
  await input.fill('802')
  const report = await exportReport(page, pdf(page))
  expect(report.name).toContain('-draft-')
  expect(report.text).toContain('Draft · unsaved changes')
  expect(report.text).toContain('58,124')
  await expect(row(page).getByRole('button', { name: /Change amount/ })).toContainText('802')
})
