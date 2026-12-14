import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { inspectPdf } from '../src/lib/pdf-generator/testing/pdfText'
import { test, expect, gotoWorkspace, readPersistedState } from './helpers/workspace'

async function coverage(page: Page) {
  const pdf = page.getByTestId('bar-report').getByTestId('generate-report')
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 85000 }),
    pdf.click(),
  ])
  const report = inspectPdf(await readFile((await download.path())!))
  expect(report.destinations['section-inputs']).toBe(4)
  expect(report.destinations['section-results']).toBe(5)
  return report.pages[3].replace(/\s+/g, ' ')
}

test('the nominal report uses the unrounded real starting budget and the full result sample', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await expect(page.getByTestId('result-budget')).toContainText('19 von 500')
  const before = await readPersistedState(page)
  const print = await coverage(page)
  expect(print).toContain('Ausgaben gedeckt 455 von 500')
  expect(print).toContain('Startbudget erreicht 19 von 500')
  expect(print).toContain('3,8 %')
  expect(print).toContain('5.241,67')
  expect(print).toContain('436 Verläufen')
  expect(print).toContain('ungerundete')
  expect(print).not.toContain('Monatsminimum erreicht')
  expect(await readPersistedState(page)).toEqual(before)
})

test('an exact minimum uses the actual independent count in a draft report', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  const amount = page.locator('#planner-lifestyleFloorMonthlyReal')
  await amount.fill('5241.67')
  await amount.blur()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  await expect
    .poll(async () => (await readPersistedState(page))?.draft?.lifestyleFloorMonthlyReal)
    .toBe(5241.67)
  const print = await coverage(page)
  expect(print).toContain('Spending funded 455 of 500')
  expect(print).toContain('Monthly minimum met 0 of 500')
  expect(print).toContain('455 paths')
  expect(print).not.toContain('Starting budget met')
  const after = await readPersistedState(page)
  expect(after?.draft?.lifestyleFloorMonthlyReal).toBe(5241.67)
  expect(after?.storedPlan?.lifestyleFloorMonthlyReal).toBe(0)
})
