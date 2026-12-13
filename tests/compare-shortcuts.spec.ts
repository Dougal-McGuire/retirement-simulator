import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  openSection,
  readPersistedState,
  sectionHeading,
  test,
} from './helpers/workspace'

test('the compact chart leaves a plan comparison and returns to Results with the correct history', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await openSection(page, 'withdrawal')
  const view = await enterCompare(page)
  const before = await readPersistedState(page)
  await page.getByTestId('dock-chart').click()
  await expect(view).toHaveCount(0)
  await expect(sectionHeading(page, 'result')).toBeFocused()
  await expect(page.getByTestId('fan-chart')).toBeInViewport({ ratio: 0.9 })
  await expect(page).toHaveURL(/#result$/)
  await page.goForward()
  await expect(view).toBeVisible()
  await expect(page).toHaveURL(/#compare$/)
  await page.goBack()
  await expect(view).toHaveCount(0)
  await expect(page).toHaveURL(/#result$/)
  expect(await readPersistedState(page)).toEqual(before)
})

test('in a comparison the active plan’s coverage leads to its actual ledger at the chosen age', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const view = await enterCompare(page)
  const before = await readPersistedState(page)
  await page.getByTestId('coverage-dock').click()
  await page.getByTestId('coverage-age').selectOption('68')
  await page.getByTestId('coverage-cashflow').click()
  await expect(view).toHaveCount(0)
  await expect(page).toHaveURL(/#cashflow$/)
  await expect(sectionHeading(page, 'cashflow')).toBeFocused()
  await expect(page.getByTestId('cashflow-year-select')).toHaveValue('68')
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(before)
})

test('a change shortcut opened from the comparison focuses that input and keeps the draft', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const slider = await nudgeLever(page)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  const view = await enterCompare(page)
  const before = await readPersistedState(page)
  await page.getByTestId('change-menu-trigger').click()
  await page.getByTestId('change-menu').getByTestId('change-jump').click()
  await expect(view).toHaveCount(0)
  await expect(slider).toBeFocused()
  await expect(slider).toBeInViewport()
  await expect(slider).toHaveAttribute('aria-valuenow', '61')
  await expect(page).toHaveURL(/#result:person$/)
  expect(await readPersistedState(page)).toEqual(before)
})

test('a direct comparison link lets the phone review open the changed field without losing the working copy', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  const slider = await nudgeLever(page)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  const before = await readPersistedState(page)
  await gotoWorkspace(page, '/en/simulation#compare')
  const view = page.getByTestId('compare-view')
  await expect(view).toBeVisible()
  await page.getByTestId('bar-dirty').click()
  const review = page.getByTestId('draft-review')
  await expect(review).toBeVisible()
  const edit = review.getByTestId('review-jump')
  await expect(edit).toBeVisible()
  await edit.click()
  await expect(view).toHaveCount(0)
  await expect(page.getByTestId('mode-edit')).toHaveAttribute('aria-pressed', 'true')
  await expect(slider).toBeFocused()
  await expect(slider).toBeInViewport()
  await expect(slider).toHaveAttribute('aria-valuenow', '61')
  expect(await readPersistedState(page)).toEqual(before)
})
