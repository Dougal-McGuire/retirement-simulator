import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  holdRun,
  nudgeLever,
  openSection,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function rateButton(page: Page) {
  const rate = page.getByTestId('success-pill')
  await expect(rate).toHaveRole('button')
  await expect(rate).toBeEnabled()
  await expect(rate).toBeInViewport({ ratio: 1 })
  const box = (await rate.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  const reachable = await rate.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return [r.left + 2, r.right - 2].every((x) =>
      [r.top + 1, r.bottom - 1].every((y) => el.contains(document.elementFromPoint(x, y)))
    )
  })
  expect(reachable).toBe(true)
  return rate
}

test('the headline explains the active plan, waits for recalculation and returns to the same figure after rotation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const before = await readPersistedState(page)
  const id = (k: string) => page.getByTestId(k)
  const rate = await rateButton(page)
  await expect(rate).toHaveAccessibleName(/Erfolgsquote 91.*Budget/)
  await rate.press('Enter')
  await expect(id('strategy-breakdown').getByRole('heading').first()).toBeFocused()
  await expect(id('breakdown-success')).toContainText('455 von 500')
  await expect(id('breakdown-budget')).toContainText('19 von 500')
  await expect(id('breakdown-explanation')).toContainText('436')
  await page.setViewportSize({ width: 768, height: 1024 })
  await expect(id('result-dock').getByTestId('success-pill')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(rate).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
  await page.setViewportSize({ width: 1194, height: 834 })
  await expect(id('verdict').getByTestId('success-pill')).toBeVisible()
  const run = await holdRun(page, 61)
  await id('editor-retirementAge-increase').click()
  await run.held()
  await expect(rate).toBeDisabled()
  await run.release()
  await expect(rate).toHaveAttribute('data-value', /^92\.6/)
  await rateButton(page)
  await rate.tap()
  await expect(id('breakdown-success')).toContainText('463 von 500')
  await expect(id('breakdown-budget')).toContainText('28 von 500')
  await id('breakdown-close').tap()
  await expect(rate).toBeFocused()
  await id('success-delta').tap()
  await expect(id('outcome-rate')).toContainText('455 von 500')
  await expect(id('outcome-rate')).toContainText('463 von 500')
  await expectNoHorizontalOverflow(page)
})

test('the pinned rate preserves the comparison scroll, edit in progress and the separate change control', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  const id = (k: string) => page.getByTestId(k)
  await expect(id('success-delta')).toBeVisible()
  await openSection(page, 'withdrawal')
  await id('withdrawal-tab-compare').tap()
  const table = id('strategy-compare-table')
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  await id('strategy-compare-budget').tap()
  const target = id('strategy-budget-target')
  await target.fill('4200.7')
  await target.blur()
  const typed = await target.inputValue()
  const before = await readPersistedState(page)
  for (const [width, height] of [
    [320, 740],
    [568, 320],
    [1194, 834],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(id('result-dock')).toHaveCSS('transform', 'none')
    const rate = await rateButton(page)
    await expect(rate).toHaveAccessibleName(/Success rate.*budget/)
    await table.evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }))
    const top = await page.evaluate(() => scrollY)
    await rate.tap()
    await expect(id('breakdown-status')).toContainText('Starting budget')
    await expect(id('breakdown-budget')).toContainText('28 of 500')
    await id('breakdown-close').tap()
    await expect(rate).toBeFocused()
    expect(Math.abs((await page.evaluate(() => scrollY)) - top)).toBeLessThan(2)
    await expect(target).toHaveValue(typed)
    await expect(id('withdrawal-tab-compare')).toHaveAttribute('aria-selected', 'true')
    await expectNoHorizontalOverflow(page)
  }
  expect(await readPersistedState(page)).toEqual(before)
})

test('with Inputs open after rotating, all 44 pixels of each stacked success action remain tappable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await page.getByTestId('editor-retirementAge-increase').click()
  const rate = page.getByTestId('success-pill')
  await expect(rate).toHaveAttribute('data-value', /^92\.6/)
  await page.setViewportSize({ width: 320, height: 780 })
  const delta = page.getByTestId('success-delta')
  await expect(delta).toBeVisible()
  await expect
    .poll(() =>
      delta.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const target = getComputedStyle(el, '::after')
        const top = box.top + el.clientTop + parseFloat(target.top)
        const hit = (y: number) => el.contains(document.elementFromPoint(box.left + 4, y))
        return hit(top + 1) && hit(top + 43)
      })
    )
    .toBe(true)
  await rateButton(page)
  await delta.tap()
  await expect(page.getByTestId('outcome-rate')).toContainText('463 von 500')
  await page.keyboard.press('Escape')
  await expect(delta).toBeFocused()
})
