import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  waitForResults,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function inspect(page: Page) {
  const details = page.getByTestId('shortfall-details')
  const living = details.locator('[aria-labelledby="lifestyle-shortfall-heading"]')
  await details.locator('summary').press('Enter')
  await expect(living).toBeVisible()
  return { details, living }
}

async function example(page: Page, changes: Record<string, string | number>) {
  await page.evaluate((changes) => {
    const key = 'retirement-simulator-store'
    const snapshot = JSON.parse(localStorage.getItem(key)!)
    for (const params of [snapshot.state.params, snapshot.state.plans[0].params])
      Object.assign(params, changes)
    localStorage.setItem(key, JSON.stringify(snapshot))
  }, changes)
  await page.reload()
  await waitForResults(page)
}

test('spending gaps and shortfalls against the starting budget use separate counts and the same full run', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const before = await readPersistedState(page)
  const { details, living } = await inspect(page)
  await expect(details.locator('summary')).toContainText('45 von 500')
  await expect(living).toContainText('Startbudget')
  await expect(living).toContainText('5.241,67')
  await expect(living).toContainText('481 von 500')
  await expect(living).toContainText('436')
  await expect(living).toContainText('326')
  await expect(living).toContainText('ungerundet')
  await expect(living.locator('dd')).toHaveText(['61', /535,03\s*€/, '22'])
  expect(await readPersistedState(page)).toEqual(before)
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(details.locator('summary')).toContainText('37 von 500')
  await expect(living).toContainText('472 von 500')
  await expect(living).toContainText('435')
  await expect(living).toContainText('288')
  await expect(living).not.toContainText('481 von 500')
  await expectNoHorizontalOverflow(page)
})

test('the starting budget gives way to the personal minimum and returns when the minimum is cleared', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  const { details, living } = await inspect(page)
  await expect(living).toContainText('481 of 500')
  await living.getByRole('button', { name: 'Set monthly minimum' }).click()
  const field = page.locator('#planner-lifestyleFloorMonthlyReal')
  await expect(field).toBeFocused()
  await field.fill('2500')
  await field.blur()
  await expect(living).toContainText('53 of 500')
  await expect(living).toContainText('€2,500')
  await expect(living).not.toContainText('starting budget')
  await expect(details.locator('summary')).toContainText('45 of 500')
  await field.fill('0')
  await field.blur()
  await expect(living).toContainText('481 of 500')
  await expect(living).toContainText('starting budget')
  await expectNoHorizontalOverflow(page)
})

test('historical, fully funded and zero-gap plans use observed shortfalls, without showing empty statistics', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await gotoWorkspace(page)
  await example(page, { marketModel: 'historical' })
  let { details, living } = await inspect(page)
  await expect(details.locator('summary')).toContainText('2 of 125')
  await expect(living).toContainText('109 of 125')
  await expect(living).toContainText('107')
  await expect(living).toContainText('32')
  await expectNoHorizontalOverflow(page)
  await example(page, {
    marketModel: 'monteCarlo',
    currentAssets: 6000000,
    withdrawalStrategy: 'fixedReal',
  })
  ;({ details, living } = await inspect(page))
  await expect(living).toContainText('0 of 500')
  await expect(living.locator('dl')).toHaveCount(0)
  await expect(details.locator('summary')).toContainText('0 of 500')
  await expectNoHorizontalOverflow(page)
})

test('the moving arrows on both shortfall actions stay inside the button', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/de/simulation')
  const { living } = await inspect(page)
  const actions = living.getByRole('button')
  await expect(actions).toHaveCount(2)
  for (const action of await actions.all()) {
    await action.hover()
    await expect
      .poll(() =>
        action.evaluate((button) => {
          const r = button.getBoundingClientRect()
          const a = button.querySelector('svg')!.getBoundingClientRect()
          return (
            a.right <= r.right + 0.5 &&
            a.left >= r.left - 0.5 &&
            a.bottom <= r.bottom &&
            a.top >= r.top
          )
        })
      )
      .toBe(true)
  }
})
