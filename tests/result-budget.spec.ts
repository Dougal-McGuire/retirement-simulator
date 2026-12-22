import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  holdRun,
  readPersistedState,
  waitForResults,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function configured(page: Page, changes: Record<string, string | number>) {
  await page.evaluate((changes) => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    for (const params of [data.state.params, data.state.plans[0].params])
      Object.assign(params, changes)
    localStorage.setItem(key, JSON.stringify(data))
  }, changes)
  await page.reload()
  await waitForResults(page)
}

test('the first result tells a flexible rule apart from a steady budget and opens the full breakdown', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const id = (k: string) => page.getByTestId(k)
  const entry = id('result-budget')
  const before = await readPersistedState(page)
  const chart = id('fan-chart')
  await expect(entry).toBeInViewport()
  await expect(entry).toHaveAccessibleName(
    /Budget jedes Jahr gedeckt.*3,8.*19 von 500.*5\.241,67.*heute/
  )
  await expect(id('success-pill')).toHaveAttribute('data-value', '91')
  // The rate alone would read as "the budget is safe".
  await expect(id('dependable-spending')).toContainText(
    'In 9 von 10 Verläufen bleiben dir jedes Jahr mindestens 2.452 €/Monat statt 5.242 €'
  )
  await expect(chart).toBeVisible()
  const y = async () => chart.evaluate((el) => el.getBoundingClientRect().top)
  const start = await y()
  await entry.press('Enter')
  const dialog = id('strategy-breakdown')
  await expect(dialog.getByRole('heading').first()).toBeFocused()
  await expect(id('breakdown-rule')).toHaveCount(0)
  await expect(id('breakdown-status')).toContainText('Startbudget')
  await expect(id('breakdown-success')).toContainText('455 von 500')
  await expect(id('breakdown-budget')).toContainText('19 von 500')
  await expect(id('breakdown-explanation')).toContainText('436')
  await id('breakdown-views').getByRole('radio').last().tap()
  await expect(id('breakdown-age')).toHaveValue('63')
  await id('breakdown-age').selectOption('78')
  await expect(id('breakdown-met')).toHaveText('245 von 500')
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
  const run = await holdRun(page, 61)
  await id('editor-retirementAge-increase').click()
  await run.held()
  await expect(entry).toBeDisabled()
  await run.release()
  await expect(entry).toBeEnabled()
  await expect(entry).toContainText('28 von 500')
  await expect(id('success-delta')).toBeInViewport()
  expect(Math.abs((await y()) - start)).toBeLessThan(2)
  await entry.tap()
  await expect(id('breakdown-explanation')).toContainText('435')
  await id('breakdown-change').tap()
  await expect(id('strategy-budget-target')).toBeFocused()
  await expect(id('strategy-budget-target')).toBeInViewport()
  expect((await readPersistedState(page))?.working?.lifestyleFloorMonthlyReal).toBe(0)
})

test('personal minimum and bequest stay separate after rotating a small screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await gotoWorkspace(page)
  await configured(page, { lifestyleFloorMonthlyReal: 2500, legacyTargetReal: 1000000 })
  const id = (k: string) => page.getByTestId(k)
  const entry = id('result-budget')
  await expect(entry).toHaveAccessibleName(
    /Minimum met every year.*89.4.*447 of 500.*€2,500.*today/
  )
  await expect(id('dependable-spending')).toContainText('€2,500')
  await entry.tap()
  await expect(id('breakdown-status')).toContainText('minimum')
  await expect(id('breakdown-success')).toContainText('143 of 500')
  await expect(id('breakdown-legacy')).toContainText('312')
  await expect(id('breakdown-budget')).toContainText('447 of 500')
  await id('breakdown-views').getByRole('radio').last().tap()
  await id('breakdown-chart').press('End')
  await expect(id('breakdown-age')).toHaveValue('90')
  await page.setViewportSize({ width: 640, height: 320 })
  await expect(id('breakdown-chart')).toBeInViewport()
  await expect(id('breakdown-age')).toHaveValue('90')
  await expectNoHorizontalOverflow(page)
  await id('breakdown-close').tap()
  await expect(entry).toBeFocused()
  await expect(entry).toBeInViewport()
})

test('results use the full run including historical and more than 1,200 paths', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page)
  const id = (k: string) => page.getByTestId(k)
  const entry = id('result-budget')
  await configured(page, { simulationRuns: 1201 })
  await expect(entry).toContainText('37 of 1,201')
  await entry.tap()
  await expect(id('breakdown-success')).toContainText('1,090 of 1,201')
  await expect(id('breakdown-budget')).toContainText('37 of 1,201')
  await id('breakdown-close').tap()
  await configured(page, { marketModel: 'historical' })
  await expect(entry).toContainText('16 of 125')
  await entry.tap()
  await expect(id('breakdown-success')).toContainText('123 of 125')
  await expect(id('breakdown-budget')).toContainText('16 of 125')
  await expectNoHorizontalOverflow(page)
})
