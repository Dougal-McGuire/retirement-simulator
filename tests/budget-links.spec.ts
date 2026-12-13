import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  openSection,
  readPersistedState,
  sectionHeading,
  test,
} from './helpers/workspace'

function entry(page: Page) {
  const dialog = page.getByTestId('coverage-details')
  const target = page.getByTestId('strategy-budget-target')
  const table = page.getByTestId('strategy-compare-table')
  const order = table.getByTestId('strategy-order')
  const link = dialog.getByTestId('coverage-budget')
  const details = page.getByTestId('shortfall-details')
  const quick = details.getByTestId('shortfall-budget')
  const ready = async () => {
    await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
    await expect(table.getByTestId('strategy-compare-row')).toHaveCount(5)
  }
  const arrived = async (amount: string) => {
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/#withdrawal$/)
    await expect(page.getByTestId('withdrawal-tab-compare')).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect(target).toBeFocused({ timeout: 15000 })
    await expect(target).toHaveValue(amount)
    await expect(target).toBeInViewport({ ratio: 0.99 })
    await expect
      .poll(() =>
        target.evaluate((el) => {
          const { left, width, top, height } = el.getBoundingClientRect()
          return document.elementFromPoint(left + width / 2, top + height / 2) === el
        })
      )
      .toBe(true)
    await expectNoHorizontalOverflow(page)
  }
  return { dialog, target, table, order, link, details, quick, arrived, ready }
}

test('spending coverage opens the monthly test without changing the inspected year or the plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const { dialog, link, ready, arrived } = entry(page)
  const before = await readPersistedState(page)
  const fan = page.getByTestId('fan-chart').getByRole('slider')
  await fan.press('ArrowRight')
  const year = await fan.getAttribute('aria-valuenow')
  await page.getByTestId('coverage-head').click()
  await dialog.getByTestId('coverage-age').selectOption('68')
  await expect(link).toHaveAccessibleName(/Budget.*5.*Regeln/)
  await link.focus()
  await link.press('Enter')
  await arrived('5.241,67')
  await ready()
  await openSection(page, 'result')
  await expect(fan).toHaveAttribute('aria-valuenow', year!)
  expect(await readPersistedState(page)).toEqual(before)
})

test('the shortfall link reaches an exact personal minimum even when the corridor has already mounted', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await expect(page.getByTestId('withdrawal-tab-corridor')).toHaveAttribute('aria-selected', 'true')
  await openPanel(page, 'rule')
  const min = page.locator('#planner-lifestyleFloorMonthlyReal')
  await min.fill('4200.75')
  await min.blur()
  await expect
    .poll(async () => (await readPersistedState(page))?.working?.lifestyleFloorMonthlyReal)
    .toBe(4200.75)
  await openSection(page, 'result')
  const { details, quick, arrived, ready } = entry(page)
  await details.locator('summary').click()
  await expect(details).toContainText('4,200.75')
  const before = await readPersistedState(page)
  await expect(quick).toBeVisible()
  await quick.click()
  await arrived('4,200.75')
  await ready()
  expect(await readPersistedState(page)).toEqual(before)
})

test('a narrow screen keeps the tested amount, sort and unfinished replacement across the coverage jump', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 680 })
  await gotoWorkspace(page)
  const { target, order, table, link, arrived, ready } = entry(page)
  await openSection(page, 'withdrawal')
  await page.getByTestId('withdrawal-tab-compare').click()
  await page.getByTestId('strategy-compare-budget').click()
  await target.fill('4100.75')
  await target.press('Enter')
  await ready()
  await order.selectOption('held:descending')
  await target.fill('3200.5')
  await page.getByTestId('withdrawal-tab-corridor').click()
  await page.setViewportSize({ width: 568, height: 320 })
  await page.getByTestId('coverage-dock').click()
  await expect(link).toBeVisible()
  await link.click()
  await arrived('3,200.5')
  await ready()
  await expect(order).toHaveValue('held:descending')
  await expect(target).toHaveAccessibleDescription(/4,100.75/)
  await expect(table.getByTestId('strategy-budget-adopt')).toHaveCount(0)
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('the monthly test is scoped to the active plan when returning from Compare', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  const { target, dialog, link, arrived, ready } = entry(page)
  await openSection(page, 'withdrawal')
  await page.getByTestId('withdrawal-tab-compare').click()
  await page.getByTestId('strategy-compare-budget').click()
  await target.fill('4100.75')
  await target.press('Enter')
  await ready()
  await duplicateActivePlan(page)
  const view = await enterCompare(page)
  const before = await readPersistedState(page)
  await page.getByTestId('coverage-dock').click()
  await expect(dialog).toBeVisible()
  await expect(link).toBeVisible()
  await link.click()
  await expect(view).toHaveCount(0)
  await arrived('5,241.67')
  await ready()
  expect(await readPersistedState(page)).toEqual(before)
})

test('a slow budget view cannot steal focus after the reader leaves', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#withdrawal')
  await expect(page.getByTestId('withdrawal-tab-corridor')).toBeVisible()
  const { link, target } = entry(page)
  await page.getByTestId('coverage-dock').click()
  await expect(link).toBeVisible()
  let release!: () => void
  const blocked = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/_next/static/chunks/**', async (route) => {
    if (route.request().resourceType() === 'script') await blocked
    await route.continue()
  })
  try {
    await link.click()
    await expect(page.getByTestId('loading-compare')).toBeVisible()
    await page.getByTestId('section-link-result').click()
    await expect(sectionHeading(page, 'result')).toBeFocused()
  } finally {
    release()
  }
  await expect(target).toBeAttached({ timeout: 30000 })
  await expect(sectionHeading(page, 'result')).toBeFocused()
  await openSection(page, 'withdrawal')
  await expect(target).toBeVisible()
  await expect(sectionHeading(page, 'withdrawal')).toBeFocused()
})
