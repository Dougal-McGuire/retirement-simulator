import type { Locator } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  readPersistedState,
  openSection,
  expectNoHorizontalOverflow,
  duplicateActivePlan,
  enterCompare,
} from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

async function clearAxes(chart: Locator, age: number) {
  const plot = chart.getByRole('slider').first()
  await expect(plot).toHaveAttribute('aria-valuenow', String(age))
  const labels = chart.locator('.ws-chart-ylabel')
  await expect(labels.first()).toBeVisible()
  await expect
    .poll(() =>
      chart.evaluate((el) => {
        const r = el.querySelector('.ws-chart-plot')!.getBoundingClientRect()
        const frame = el.getBoundingClientRect()
        const problems: string[] = []
        const plot = el.querySelector('.ws-chart-plot')!
        const axis = el.querySelector('.ws-chart-axis')!.getBoundingClientRect()
        for (const mark of plot.querySelectorAll('.ws-year-cursor > span')) {
          const point = mark.getBoundingClientRect()
          if (!point.width) continue
          if (
            (point.left < r.left - 1 || point.right > r.right + 1) &&
            getComputedStyle(plot).overflowX !== 'visible'
          )
            problems.push('clipped cursor')
          if (point.bottom > axis.top + 1) problems.push('cursor over age')
        }
        for (const selector of ['.ws-chart-ylabel', '.ws-chart-axis span', '.ws-fan-marker']) {
          const boxes: DOMRect[] = []
          for (const tick of el.querySelectorAll(selector)) {
            const rect = tick.getBoundingClientRect()
            if (!rect.width) continue
            if (rect.left < frame.left - 1 || rect.right > frame.right + 1)
              problems.push('outside ' + tick.textContent)
            if (
              selector === '.ws-chart-ylabel' &&
              (rect.right > r.left - 3 || rect.top < r.top - 1 || rect.bottom > r.bottom + 1)
            )
              problems.push('scale ' + tick.textContent)
            if (
              selector === '.ws-fan-marker' &&
              (rect.left < r.left - 1 || rect.right > r.right + 1)
            )
              problems.push('marker ' + tick.textContent)
            if (
              boxes.some(
                (b) =>
                  Math.min(b.right, rect.right) > Math.max(b.left, rect.left) &&
                  Math.min(b.bottom, rect.bottom) > Math.max(b.top, rect.top)
              )
            )
              problems.push('overlap ' + tick.textContent)
            boxes.push(rect)
          }
        }
        return problems
      })
    )
    .toEqual([])
  await expect(chart.locator('.ws-chart-axis [data-current]')).toHaveText(String(age))
}

test('the first-year marker stays clear of the euro scale after changing retirement age', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  await page.getByTestId('display-toggle').getByRole('radio').last().tap()
  await page.getByTestId('mode-edit').tap()
  await page.getByTestId('editor-retirementAge-increase').tap()
  await expect(page.getByTestId('end-assets-delta')).toBeVisible()
  await openSection(page, 'result')
  const chart = page.getByTestId('fan-chart')
  await clearAxes(chart, 61)
  await chart.locator('.ws-fan-marker[data-marker="pension"]').tap()
  await clearAxes(chart, 67)
  const plot = chart.getByRole('slider')
  await plot.press('ArrowLeft')
  await clearAxes(chart, 66)
  await plot.press('End')
  await clearAxes(chart, 90)
  await plot.press('ArrowLeft')
  await clearAxes(chart, 89)
  await plot.press('Home')
  await clearAxes(chart, 55)
  await expectNoHorizontalOverflow(page)
  expect((await readPersistedState(page))?.draft?.retirementAge).toBe(61)
})

test('the plot remains the touch reference in the expanded and ordinary view, including near a three-digit endpoint', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation')
  const horizon = page.locator('#editor-endAge')
  await horizon.fill('110')
  await horizon.blur()
  const chart = page.getByTestId('fan-chart')
  const plot = chart.getByRole('slider')
  await expect(plot).toHaveAttribute('aria-valuemax', '110')
  const selection = chart.getByRole('combobox').first()
  await selection.selectOption('109')
  await clearAxes(chart, 109)
  await page.setViewportSize({ width: 320, height: 740 })
  await openSection(page, 'result')
  await clearAxes(chart, 109)
  await chart.getByTestId('fan-expand').tap()
  await selection.selectOption('110')
  await clearAxes(chart, 110)
  const box = (await plot.boundingBox())!
  expect(box.height).toBeGreaterThan(300)
  await plot.tap({ position: { x: box.width * 0.6, y: box.height * 0.67 } })
  await clearAxes(chart, 88)
  await page.keyboard.press('Escape')
  await clearAxes(chart, 88)
  await expectNoHorizontalOverflow(page)
})

test('the setup and comparison previews identify a selected year between the regular labels', async ({
  page,
}) => {
  test.slow()
  const { overview } = await setup(page, 'en', 1194, 834)
  const wizard = page.getByTestId('wizard-assets-chart')
  await wizard.getByRole('combobox').selectOption('68')
  await clearAxes(wizard, 68)
  await overview.tap()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/)
  await duplicateActivePlan(page)
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  const compare = view.getByTestId('compare-fan-chart')
  await compare.getByRole('combobox').selectOption('68')
  await clearAxes(compare, 68)
  await page.setViewportSize({ width: 320, height: 740 })
  await clearAxes(compare, 68)
  await expectNoHorizontalOverflow(page)
})

test('the illustrative chart keeps the same euro scale and age marker before entering a plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/de')
  const chart = page.getByTestId('landing-fan')
  await expect(page.getByTestId('landing-pension')).toBeEnabled()
  await chart.locator('.lp-fan-marker[data-marker="pension"]').tap()
  await clearAxes(chart, 67)
  const before = await readPersistedState(page)
  await chart.getByRole('slider').press('ArrowRight')
  await clearAxes(chart, 68)
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
})
