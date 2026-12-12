import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  sectionHeading,
  test,
} from './helpers/workspace'

function readout(page: Page) {
  const details = page.getByTestId('shortfall-details')
  const summary = details.locator('summary')
  const chart = details.getByTestId('gap-chart')
  const pick = details.getByTestId('gap-age')
  const newCount = details.getByTestId('gap-new-count')
  const total = details.getByTestId('gap-cumulative')
  const first = details.getByTestId('gap-first')
  const peak = details.getByTestId('gap-peak')
  const link = details.getByTestId('gap-to-cashflow')
  return { details, summary, chart, pick, newCount, total, first, peak, link }
}

test('directly expanding shortfalls reveals the figures below the pinned dock, with full touch targets', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const { summary, details, chart, link } = readout(page)
  await summary.click()
  const metrics = details.locator('.ws-shortfalls-metrics').first()
  await expect(metrics).toBeInViewport({ ratio: 0.999 })
  await expect(chart).toBeInViewport({ ratio: 0.999 })
  await expect(link).toBeInViewport({ ratio: 0.999 })
  await expect
    .poll(() =>
      summary.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(box.left + 18, box.top + 14))
      })
    )
    .toBe(true)
  for (const target of await details.getByRole('button').all()) {
    const box = (await target.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  }
  await expect(details.getByTestId('gap-typical')).toContainText('Median')
  await summary.click()
  await expect(chart).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('the first gaps add up once to the affected paths while the running count never decreases', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  const { summary, chart, pick, newCount, total, first, peak, details } = readout(page)
  const plan = await readPersistedState(page)
  await page.getByTestId('bad-case-link').click()
  await expect(summary).toBeFocused()
  await expect(chart).toHaveAttribute('role', 'slider')
  await expect(summary).toContainText('45 of 500')
  const ageWithMost = Number(await pick.inputValue())
  await chart.press('Home')
  await expect(pick).toHaveValue('55')
  await expect(newCount).toHaveText('0')
  await expect(total).toContainText('0 of 500')
  await expect(details.getByTestId('previous-year')).toBeDisabled()
  const counts: number[] = []
  let sum = 0
  for (let age = 55; age <= 90; age++) {
    if (age > 55) await chart.press('ArrowRight')
    await expect(pick).toHaveValue(String(age))
    const count = Number(await newCount.innerText())
    counts.push(count)
    sum += count
    await expect(total).toContainText(`${sum} of 500`)
  }
  expect(sum).toBe(45)
  await expect(details.getByTestId('next-year')).toBeDisabled()
  expect(ageWithMost).toBe(55 + counts.indexOf(Math.max(...counts)))
  await first.click()
  const firstAge = 55 + counts.findIndex((count) => count > 0)
  await expect(pick).toHaveValue(String(firstAge))
  await chart.press('ArrowLeft')
  await expect(total).toHaveText('0 of 500')
  await peak.click()
  await expect(newCount).toHaveText(String(Math.max(...counts)))
  await expect(pick).toHaveValue(String(ageWithMost))
  await chart.press('PageDown')
  await expect(pick).toHaveValue(String(Math.max(55, ageWithMost - 5)))
  await chart.press('End')
  await expect(chart).toHaveAttribute('aria-valuetext', /90.*45 of 500/)
  expect(await readPersistedState(page)).toEqual(plan)
  await expectNoHorizontalOverflow(page)
})

test('tapping an age takes that year into the ledger and the asset chart without editing the plan', async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true })
  try {
    await gotoWorkspace(page, '/de/simulation')
    const { summary, pick, link, chart } = readout(page)
    await summary.tap()
    await expect(chart).toBeInViewport({ ratio: 0.999 })
    await chart.locator('[data-target-age="90"]').tap()
    await expect(pick).toHaveValue('90')
    const box = (await chart.boundingBox())!
    await page.touchscreen.tap(box.x + box.width * (12.5 / 36), box.y + box.height / 2)
    await expect(pick).toHaveValue('67')
    await expect(link).toHaveAccessibleName(/Geldfluss.*67/)
    await link.tap()
    await expect(sectionHeading(page, 'cashflow')).toBeFocused()
    const ledger = page.getByTestId('cashflow-year-select')
    await expect(ledger).toHaveValue('67')
    await ledger.selectOption('75')
    await page.getByTestId('section-link-result').tap()
    await expect(page.getByTestId('fan-chart').getByRole('slider')).toHaveAttribute(
      'aria-valuenow',
      '75'
    )
    await expect(pick).toHaveValue('75')
    await expectNoHorizontalOverflow(page)
    expect((await readPersistedState(page))?.draft).toBeNull()
  } finally {
    await page.close()
  }
})

test('funding gap counts update across market models and disappear on a gap-free plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const { summary, chart, total, details, pick } = readout(page)
  await summary.click()
  await pick.selectOption('90')
  await expect(page.getByTestId('fan-chart').getByRole('slider')).toHaveAttribute(
    'aria-valuenow',
    '90'
  )
  await expect(total).toHaveText('45 of 500')
  await openPanel(page, 'savings')
  const assets = page.locator('#editor-currentAssets')
  await assets.fill('50000')
  await assets.blur()
  await expect(total).not.toHaveText('45 of 500', { timeout: 30000 })
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await expect(total).toHaveText(/\d+ of 125/, { timeout: 30000 })
  await expect(summary).toContainText(await total.innerText())
  await expect(pick).toHaveValue('90')
  await openPanel(page, 'savings')
  await assets.fill('25000000')
  await assets.blur()
  await expect(summary).toContainText('0 of 125', { timeout: 30000 })
  await expect(chart).toHaveCount(0)
  await expect(details.getByTestId('gap-typical')).toHaveCount(0)
  await expect(details.getByRole('button', { name: 'Set monthly minimum' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('opening at the most common age or pressing its inactive shortcut leaves the asset year alone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const { summary, pick, peak } = readout(page)
  const fan = page.getByTestId('fan-chart').getByRole('slider')
  await expect(fan).toHaveAttribute('aria-valuenow', '60')
  await summary.press('Enter')
  await expect(peak).toHaveAttribute('aria-disabled', 'true')
  await expect(pick).toHaveValue('90')
  await expect(fan).toHaveAttribute('aria-valuenow', '60')
  await peak.press('Enter')
  await expect(fan).toHaveAttribute('aria-valuenow', '60')
  await pick.selectOption('71')
  await expect(peak).toHaveAttribute('aria-disabled', 'false')
  await expect(fan).toHaveAttribute('aria-valuenow', '71')
  await peak.press('Enter')
  await expect(fan).toHaveAttribute('aria-valuenow', '90')
})

test('one jump suffices when every path first falls short in the same year', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'savings')
  for (const key of ['currentAssets', 'annualSavings']) {
    const field = page.locator(`#editor-${key}`)
    await field.fill('0')
    await field.blur()
  }
  const { summary, chart, first, peak, newCount, total, pick } = readout(page)
  await expect(summary).toContainText('500 of 500', { timeout: 30000 })
  await summary.click()
  await expect(first).toContainText('First and most common')
  await expect(peak).toHaveCount(0)
  await expect(newCount).toHaveText('500')
  const age = await pick.inputValue()
  await chart.press('ArrowRight')
  await expect(newCount).toHaveText('0')
  await expect(total).toHaveText('500 of 500')
  await first.click()
  await expect(pick).toHaveValue(age)
  await expect(newCount).toHaveText('500')
  await expectNoHorizontalOverflow(page)
})

test('the chart, age and running count stay together when the chart receives focus in landscape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  const { summary, chart, pick, total, link } = readout(page)
  await summary.press('Enter')
  await chart.press('Home')
  await expect(pick).toHaveValue('55')
  await expect(total).toHaveText('0 von 500')
  for (const item of [pick, total, link, chart]) {
    await expect
      .poll(() =>
        item.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return [y + height * 0.25, y + height * 0.75].every((py) =>
            el.contains(document.elementFromPoint(x + width / 2, py))
          )
        })
      )
      .toBe(true)
  }
  await expectNoHorizontalOverflow(page)
})
