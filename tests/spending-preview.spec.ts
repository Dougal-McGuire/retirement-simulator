import type { Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  readPersistedState,
  openSection,
  waitForResults,
  waitForLeversMeasured,
} from './helpers/workspace'

test.use({ hasTouch: true })
async function example(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto(`/${lang}`)
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  await openSection(page, 'levers')
  const list = await waitForLeversMeasured(page)
  return list.locator('[data-lever="lowerSpending"]')
}

test('the spending preview identifies every affected item and period without editing the plan', async ({
  page,
}) => {
  test.slow()
  const row = await example(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  const changes = row.getByTestId('spending-changes')
  const toggle = changes.locator('summary')
  await expect(toggle).toHaveText('Betroffene Ausgaben (9)')
  expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect(changes.locator('li').first()).not.toBeVisible()
  await toggle.focus()
  await toggle.press('Enter')
  const bills = changes.locator('li')
  await expect(bills).toHaveCount(9)
  await expect(bills.first()).toContainText('Pflegekosten')
  await expect(bills.first()).toContainText('Alter 82–90 · Monatlich')
  await expect(bills.first().locator('dd')).toHaveText(['2.200 €', '1.980 €', '−220 €'])
  await expect(changes).not.toContainText('Dachsanierung')
  await expect(changes).toContainText('Gesamter Plan · Jährlich')
  await expectNoHorizontalOverflow(page)
  await toggle.press('Space')
  await expect(bills.first()).not.toBeVisible()
  await page.setViewportSize({ width: 320, height: 740 })
  const lines = await toggle
    .locator('span')
    .evaluate(
      (label) =>
        label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight)
    )
  expect(lines).toBeLessThan(1.1)
  await expect(toggle).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
})

test('the joint preview updates with the selection, keeps the result reachable and matches Apply and Undo', async ({
  page,
}) => {
  test.slow()
  await example(page, 'en', 320, 740)
  const before = await readPersistedState(page)
  await page.getByTestId('combine-levers').tap()
  const panel = page.getByTestId('combined-impact')
  const choice = panel.getByTestId('combine-lowerSpending')
  const answer = panel.getByTestId('combined-outcome')
  await expect(answer).toHaveAttribute('data-rate', /\d/, { timeout: 45000 })
  const rate = await answer.getAttribute('data-rate')
  const changes = panel.getByTestId('spending-changes')
  await expect(changes.locator('summary')).toBeVisible()
  await changes.locator('summary').tap()
  const item = changes.locator('[data-expense="demo-care"]')
  await expect(item).toContainText('Care costs')
  await expect(item).toContainText('Age 82–90 · Monthly')
  await expect(item.locator('dd')).toHaveText(['€2,200', '€1,980', '−€220'])
  await expect(changes).not.toContainText('Roof renovation')
  await expect(answer).toHaveAttribute('data-rate', rate!)
  const jump = panel.getByTestId('combine-jump')
  await changes
    .locator('li')
    .nth(5)
    .evaluate((row) => row.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(panel.locator('#combination-result')).not.toBeInViewport()
  await expect(jump).toContainText('Outcome')
  await expect(jump).toBeInViewport()
  await jump.tap()
  await expect(panel.locator('#combination-result')).toBeFocused()
  await expect(panel.locator('#combination-result')).toBeInViewport()
  await jump.tap()
  await choice.uncheck()
  await expect(changes).toHaveCount(0)
  await choice.check()
  await expect(answer).toHaveAttribute('data-rate', rate!, { timeout: 45000 })
  await expect(changes.locator('summary')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
  await panel.getByTestId('combine-apply').tap()
  const undo = page.getByTestId('combined-applied-toast-undo')
  await expect(undo).toBeVisible()
  const flows = (await readPersistedState(page))?.working?.cashFlows
  expect(flows).toContainEqual(expect.objectContaining({ id: 'demo-care', amount: 1980 }))
  expect(flows).toContainEqual(expect.objectContaining({ id: 'demo-roof', amount: 28000 }))
  await undo.tap()
  await expect.poll(() => readPersistedState(page)).toEqual(before)
})
