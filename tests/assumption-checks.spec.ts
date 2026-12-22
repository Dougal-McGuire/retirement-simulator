import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow, gotoWorkspace } from './helpers/workspace'

const RANGE = /^\d{1,3}(–\d{1,3})?\s?%$/

test('the head states how far one point of return moves the success rate', async ({ page }) => {
  await gotoWorkspace(page, '/de/simulation')
  const head = page.locator('#result')
  const range = head.getByTestId('return-range')
  const value = range.locator('strong')
  await expect(value).toHaveText(RANGE)
  const [low, high] = (await value.innerText()).match(/\d+/g)!.map(Number)
  const rate = Number(await page.getByTestId('success-pill').getAttribute('data-value'))
  expect(low).toBeLessThan(rate)
  expect(high).toBeGreaterThan(rate)
  // The sampling interval is explained, no longer offered as the uncertainty.
  await expect(head.getByTestId('simulation-precision')).not.toContainText('Intervall')
})

test('the range leads to the list, which measures every assumption once', async ({ page }) => {
  await gotoWorkspace(page, '/en/simulation')
  const range = page.locator('#result').getByTestId('return-range')
  await expect(range.locator('strong')).toHaveText(RANGE)
  const summary = await range.locator('strong').innerText()
  await range.getByRole('button').click()
  await expect(page.locator('#levers-assumptions-title')).toBeFocused()

  const list = page.getByTestId('assumption-checks')
  await expect(list).toHaveAttribute('data-measure', 'ready')
  const rate = async (check: string) =>
    parseFloat(await list.locator(`tr[data-check="${check}"] td`).first().innerText())
  const plan = await rate('plan')
  const lower = await rate('lowerReturn')
  const higher = await rate('higherReturn')
  expect(lower).toBeLessThan(plan)
  expect(higher).toBeGreaterThan(plan)
  expect(await rate('higherInflation')).toBeLessThan(plan)
  expect(await rate('longerLife')).toBeLessThan(plan)
  expect(summary).toContain(String(Math.round(lower)))
  // The monthly amount nine in ten paths keep.
  await expect(list.locator('tr[data-check="lowerReturn"] td').last()).toHaveText(/€[\d,]+/)

  for (const width of [320, 390, 834, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await expectNoHorizontalOverflow(page)
  }
})

test('recorded history only asks how long the plan has to last', async ({ page }) => {
  await gotoWorkspace(page, '/en/simulation#assumptions:market')
  await page.getByTestId('market-model-historical').click()
  await expect(page.locator('#result').getByTestId('simulation-precision')).toContainText(
    'historical starting years'
  )
  await expect(page.locator('#result').getByTestId('return-range')).toHaveCount(0)
  await page.goto('/en/simulation#levers')
  const rows = page.getByTestId('assumption-checks').locator('tbody tr')
  await expect(rows).toHaveCount(2)
  await expect(rows.last()).toContainText('longer')
})

test('a couple also sees what one of them would live on alone', async ({ page }) => {
  await gotoWorkspace(page, '/de/simulation#assumptions:market')
  await page.getByTestId('tax-block').locator('summary').first().click()
  await page.getByTestId('household-type-couple').click()
  await page.getByTestId('section-link-levers').click()
  const list = page.getByTestId('assumption-checks')
  const row = list.locator('[data-check="survivor"]')
  await row.scrollIntoViewIfNeeded()
  await expect(row).toContainText('lebt nur noch einer von euch')
  await expect(row).toContainText(/55\s% der größten Rente, 70\s% der Ausgaben/)
  await expect(list.getByTestId('survivor-note')).toContainText('Sterbetafel 2023/2025')
  await expect(list).toHaveAttribute('data-measure', 'ready', { timeout: 20_000 })
  await expect(row.locator('td').first()).toHaveText(/\d/)
  await expect(list.getByTestId('longevity-note')).toContainText('Paaren aus Frau und Mann')
})
