import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function assets(page: Page, width: number, height: number, locale = 'de') {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${locale}/simulation`)
  const chart = page.getByTestId('fan-chart')
  const plot = chart.getByRole('slider')
  const tag = page.getByTestId('fan-median-pin')
  const amount = chart.getByTestId('year-median')
  await expect(amount).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const tap = async (age: number) => {
    const box = (await plot.boundingBox())!
    await page.touchscreen.tap(
      box.x + Math.max(1, Math.min(box.width - 1, (box.width * (age - 55)) / 35)),
      box.y + box.height * 0.65
    )
    await expect(plot).toHaveAttribute('aria-valuenow', String(age))
  }
  return { chart, plot, tag, amount, tap }
}

test('a short tablet keeps the result, asset plot and reader together before and after an age edit', async ({
  page,
}) => {
  const { chart, plot, tag, amount } = await assets(page, 1194, 680)
  const visible = async () => {
    await expect
      .poll(() => chart.evaluate((el) => Math.round(el.getBoundingClientRect().bottom)))
      .toBeLessThanOrEqual(680)
    await expect(amount).toBeInViewport({ ratio: 1 })
    await expect(tag).toBeHidden()
    expect((await plot.boundingBox())!.height).toBeGreaterThanOrEqual(180)
  }
  await visible()
  const start = await plot.boundingBox()
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(plot).toHaveAttribute('aria-valuenow', '61')
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /^92/)
  await visible()
  const after = await plot.boundingBox()
  expect(Math.abs(after!.y - start!.y)).toBeLessThan(3)
  await chart.getByTestId('fan-table-toggle').click()
  await expect(chart.getByTestId('fan-table')).toBeVisible()
  await expect(amount).toBeInViewport({ ratio: 1 })
  await expect(chart.getByTestId('fan-table').locator('tr[aria-current="true"]')).toContainText(
    '61'
  )
  await chart.getByTestId('fan-table-toggle').click()
  await visible()
  await expectNoHorizontalOverflow(page)
})

test('in phone landscape the chart shows the chosen age and balance until its reader comes back', async ({
  page,
}) => {
  const { plot, chart, tag, amount, tap } = await assets(page, 568, 320, 'en')
  const before = await readPersistedState(page)
  const center = () =>
    plot.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await center()
  await expect(amount).not.toBeInViewport()
  for (const age of [60, 78, 90, 55]) {
    await tap(age)
    await expect(tag).toHaveAttribute('aria-hidden', 'true')
    await expect(tag).toContainText(`Median at ${age}`)
    await expect(tag.locator('strong')).toHaveText(await amount.innerText())
    await expect(tag).toBeInViewport({ ratio: 1 })
    await expect(plot).toHaveAttribute('aria-valuetext', new RegExp(`Age ${age}, median`))
    await expect(chart.getByTestId('year-cashflow')).toHaveAccessibleName(new RegExp(String(age)))
  }
  await plot.press('End')
  await expect(tag).toContainText('Median at 90')
  const nominal = await amount.innerText()
  await page.getByTestId('display-toggle').getByRole('radio').last().click()
  await expect(amount).not.toHaveText(nominal)
  await center()
  await expect(tag.locator('strong')).toHaveText(await amount.innerText())
  await page.setViewportSize({ width: 390, height: 844 })
  await amount.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(amount).toBeInViewport({ ratio: 1 })
  await expect(tag).toBeHidden()
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
})
