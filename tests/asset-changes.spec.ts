import type { Locator, Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  showCanvas,
  test,
} from './helpers/workspace'

async function editRetirement(page: Page, action: 'increase' | 'decrease' = 'increase') {
  await openPanel(page, 'person')
  await page.getByTestId(`editor-retirementAge-${action}`).click()
  await showCanvas(page)
  await expect(page.getByTestId('fan-ghost')).toHaveCount(1)
}

async function values(chart: Locator) {
  return chart
    .getByTestId('fan-table')
    .locator('tbody tr')
    .evaluateAll((rows) => {
      const number = (cell: Element | null) => Number(cell?.textContent?.replace(/\D/g, ''))
      return rows.map((row) => {
        const current = row.querySelector('td[data-values=median]')
        const saved = row.querySelector('td[data-values=saved]')
        const age = number(row.querySelector('th'))
        return {
          age,
          current: current?.textContent,
          saved: saved?.textContent,
          delta: number(current) - number(saved),
        }
      })
    })
}

test('the draft change at an age is the exact difference between the two displayed medians', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const chart = page.getByTestId('fan-chart')
  const change = chart.getByTestId('year-change')
  await expect(change).toHaveCount(0)
  const plot = chart.getByRole('slider', { name: 'Vermögen nach Alter' })
  await plot.press('End')
  await editRetirement(page)
  await expect(change).toHaveAttribute('aria-expanded', 'false')
  await expect(change).toHaveAccessibleName(/90/)
  await expect(change).toBeVisible()
  await change.click()
  const bars = chart.getByTestId('year-differences')
  const current = chart.getByTestId('difference-current')
  const saved = chart.getByTestId('difference-saved')
  const delta = chart.getByTestId('difference-amount')
  const signed = (amount: number) =>
    (amount > 0 ? '+' : amount < 0 ? '−' : '±') + Math.abs(amount).toLocaleString('de-DE') + ' €'
  const assertAge = async (age: number) => {
    const pair = (await values(chart)).find((row) => row.age === age)!
    await expect(current).toHaveText(pair.current!)
    await expect(saved).toHaveText(pair.saved!)
    await expect(delta).toHaveText(signed(pair.delta))
    await expect(bars).toHaveAttribute('aria-valuenow', String(age))
    await expect(plot).toHaveAttribute('aria-valuenow', String(age))
    await expect(chart.getByTestId('year-cashflow')).toHaveAccessibleName('Geldfluss mit ' + age)
  }
  await assertAge(90)
  await expect(delta).toHaveText(/^\+/)
  const scale = chart.getByTestId('year-differences-scale')
  await expect(scale).toContainText('0 €')
  await expect(scale).toContainText('+')
  await expect(scale).toHaveAttribute('aria-hidden', 'true')
  await bars.press('Home')
  await assertAge(55)
  await expect(delta).toHaveText('±0 €')
  await bars.press('PageUp')
  await bars.press('ArrowRight')
  await assertAge(61)
  await plot.press('PageUp')
  await assertAge(66)
  const before = await current.textContent()
  await page.getByTestId('display-toggle').getByRole('radio').nth(1).click()
  await expect(current).not.toHaveText(before!)
  await assertAge(66)
  const [biggest] = (await values(chart)).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  await chart.getByTestId('difference-peak').click()
  await assertAge(biggest.age)
  await page.getByTestId('command-save').click()
  await expect(change).toHaveCount(0)
  await expect(bars).toHaveCount(0)
  await expect(plot).toHaveAttribute('aria-valuenow', String(biggest.age))
  await expectNoHorizontalOverflow(page)
})

test('the change chart compares matching ages only, including after moving both ends of a plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  const chart = page.getByTestId('fan-chart')
  const selected = chart.getByRole('slider', { name: /Assets/i })
  await selected.press('End')
  const original = await chart.getByTestId('year-median').textContent()
  await openPanel(page, 'person')
  for (const [id, value] of [
    ['currentAge', '52'],
    ['endAge', '96'],
  ]) {
    const field = page.locator('#editor-' + id)
    await field.fill(value)
    await field.blur()
  }
  await expect(selected).toHaveAttribute('aria-valuemin', '52')
  await expect(selected).toHaveAttribute('aria-valuemax', '96')
  const change = chart.getByTestId('year-change')
  await expect(change).toBeVisible()
  await change.click()
  const bars = chart.getByTestId('year-differences')
  await expect(bars).toHaveAttribute('aria-valuenow', '90')
  const saved = chart.getByTestId('difference-saved')
  await expect(saved).toHaveText(original!)
  await bars.press('Home')
  for (const age of [52, 96]) {
    if (age === 96) await bars.press('End')
    await expect(bars).toHaveAttribute('aria-valuenow', String(age))
    await expect(saved).toHaveText('—')
    await expect(chart.getByTestId('difference-amount')).toHaveText('—')
    await expect(bars).toHaveAttribute('aria-valuetext', /outside|no saved/i)
  }
  await expect(bars.locator('[data-missing]')).toHaveCount(9)
  await chart.getByTestId('difference-peak').click()
  await expect(saved).not.toHaveText('—')
  await expectNoHorizontalOverflow(page)
})

test('a narrow phone can inspect a drop, scrub to another age and follow it to cash flow', async ({
  browser,
}) => {
  test.slow()
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true })
  try {
    await gotoWorkspace(page, '/de/simulation')
    await editRetirement(page, 'decrease')
    const chart = page.getByTestId('fan-chart')
    const plot = chart.getByRole('slider', { name: 'Vermögen nach Alter' })
    await plot.press('End')
    const change = chart.getByTestId('year-change')
    await expect(change).toContainText('−')
    await change.tap()
    const bars = chart.getByTestId('year-differences')
    await expect(bars).toBeVisible()
    await expect(chart.getByTestId('difference-amount')).toHaveText(/^−/)
    await expectNoHorizontalOverflow(page)
    await bars.scrollIntoViewIfNeeded()
    const box = (await bars.boundingBox())!
    await bars.tap({ position: { x: (box.width * 13.5) / 36, y: box.height * 0.55 } })
    await expect(bars).toHaveAttribute('aria-valuenow', '68')
    await expect(plot).toHaveAttribute('aria-valuenow', '68')
    await chart.getByTestId('year-cashflow').tap()
    await expect(page.getByTestId('cashflow-year-select')).toHaveValue('68')
    await page.getByTestId('section-link-result').tap()
    await expect(change).toHaveAttribute('aria-expanded', 'true')
    await expect(bars).toHaveAttribute('aria-valuenow', '68')
    await chart.getByTestId('fan-options-trigger').tap()
    await chart.getByTestId('fan-options').getByRole('button', { name: 'Arbeitszeit' }).tap()
    await page.keyboard.press('Escape')
    await expect(bars).toHaveAttribute('aria-valuemax', '58')
    await expect(bars.locator('.ws-bar-column')).toHaveCount(4)
    await expect(bars.locator('[data-current]')).toHaveCount(1)
    await chart.getByTestId('fan-range-reset').tap()
    await change.tap()
    await expect(bars).toBeHidden()
    await chart.getByTestId('fan-table-toggle').tap()
    await chart.getByRole('button', { name: 'gespeichert', exact: true }).tap()
    const table = chart.getByTestId('fan-table')
    await expect(table.getByRole('columnheader', { name: 'Änderung' })).toBeVisible()
    expect(await table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await expectNoHorizontalOverflow(page)
  } finally {
    await page.close()
  }
})

test('the accessible table and year details include the same signed draft changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await editRetirement(page)
  const chart = page.getByTestId('fan-chart')
  await expect(chart.getByTestId('year-change')).toBeVisible()
  await chart.getByRole('slider', { name: 'Assets by age' }).press('End')
  await chart.getByTestId('year-median').click()
  const detail = chart.getByTestId('year-change-detail')
  await expect(detail).toBeVisible()
  const signed = await detail.textContent()
  expect(signed).toMatch(/^\+€/)
  await page.keyboard.press('Escape')
  await chart.getByTestId('fan-table-toggle').click()
  await chart.getByRole('button', { name: 'saved', exact: true }).click()
  const table = chart.getByTestId('fan-table')
  const row = table.locator('tbody tr[aria-current]')
  await expect(row.locator('td[data-values=change]')).toBeVisible()
  await expect(row.locator('td[data-values=change]')).toHaveText(signed!)
  await expect(table.getByRole('columnheader', { name: /change/i })).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('three-digit ages and the last amount fit between the phone and tablet layouts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page)
  const chart = page.getByTestId('fan-chart')
  await openPanel(page, 'person')
  for (const [id, value] of [
    ['currentAge', '40'],
    ['endAge', '110'],
  ]) {
    const field = page.locator('#editor-' + id)
    await field.fill(value)
    await field.blur()
  }
  const plot = chart.getByRole('slider', { name: 'Assets by age' })
  await expect(plot).toHaveAttribute('aria-valuemax', '110')
  await expect(chart.getByTestId('year-change')).toBeVisible()
  await page.setViewportSize({ width: 640, height: 820 })
  await showCanvas(page)
  await plot.press('End')
  await expect(plot).toHaveAttribute('aria-valuenow', '110')
  const toggle = chart.getByTestId('fan-table-toggle')
  const table = chart.getByTestId('fan-table')
  await toggle.click()
  const saved = chart.getByRole('button', { name: 'saved', exact: true })
  if (await saved.isVisible()) await saved.click()
  await expect(table.getByRole('columnheader', { name: 'Change' })).toBeVisible()
  expect(await table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await toggle.click()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(chart.locator('.ws-chart-axis [data-current]')).toHaveText('110')
  expect(await chart.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await expectNoHorizontalOverflow(page)
})
