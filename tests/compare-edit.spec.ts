import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPlanMenu,
  readPersistedState,
  test,
  waitForResults,
} from './helpers/workspace'

test.use({ hasTouch: true })

async function changeCopy(page: Page) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await waitForResults(page)
  await page.getByTestId('editor-retirementAge-increase').tap()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', '92.6')
  const view = await enterCompare(page)
  const headings = view.getByTestId('compare-plan-result')
  await expect(headings).toHaveCount(2, { timeout: 45000 })
  return headings
}

test('editing the reference heading returns to its draft directly on a narrow phone', async ({
  page,
}) => {
  const headings = await changeCopy(page)
  await page.setViewportSize({ width: 320, height: 740 })
  const label = headings.first()
  await expect(label).toHaveAccessibleName(/Base plan 2.*55–90/)
  const edit = label.getByRole('button', { name: 'Edit: Base plan 2 55–90', exact: true })
  await expect(edit).toHaveText('Base plan 2 55–90')
  await expect(edit).toBeInViewport({ ratio: 1 })
  const before = await readPersistedState(page)
  expect(before?.draft?.retirementAge).toBe(61)
  await edit.tap()
  await expect(page.getByTestId('plan-switch-guard')).toHaveCount(0)
  await expect(page.getByTestId('compare-view')).toHaveCount(0)
  await expect(page.getByTestId('mode-edit')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan 2')
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})

test('the alternative heading restores keyboard focus on cancel and saves the reference before switching', async ({
  page,
}) => {
  test.slow()
  const headings = await changeCopy(page)
  const edit = headings.last().getByRole('button', { name: 'Edit: Base plan 55–90', exact: true })
  await expect(edit).toBeVisible()
  const before = await readPersistedState(page)
  await edit.press('Enter')
  const guard = page.getByTestId('plan-switch-guard')
  await expect(guard).toContainText('Base plan 2')
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
  await expect(edit).toBeInViewport({ ratio: 1 })
  expect(await readPersistedState(page)).toEqual(before)
  await edit.press('Space')
  await guard.getByTestId('plan-switch-save').tap()
  await expect(page.getByTestId('compare-view')).toHaveCount(0)
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan')
  await expect(page.getByTestId('edit-panel')).toBeInViewport()
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ storedPlan: { retirementAge: 60 }, draft: null })
  const menu = await openPlanMenu(page)
  await menu.getByRole('menuitemradio', { name: /Base plan 2/ }).click()
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ storedPlan: { retirementAge: 61 }, draft: null })
})

test('three German plan headings expose the correct touch target after rotation', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await page.getByTestId('plan-menu-trigger').click()
  await page.getByTestId('plan-menu-duplicate').click()
  await page.locator('#plan-menu-duplicate-name').press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await waitForResults(page)
  const view = await enterCompare(page)
  const headings = view.getByTestId('compare-plan-result')
  await expect(headings).toHaveCount(2, { timeout: 45000 })
  await view.getByRole('button', { name: /Plan als Kopie|[Kk]opie|Plan hinzu/ }).tap()
  await expect(headings).toHaveCount(3, { timeout: 45000 })
  await page.setViewportSize({ width: 320, height: 740 })
  const chips = view.locator('.compare-plans button[aria-pressed=true]')
  await expect(chips).toHaveCount(3)
  for (const [index, chip] of (await chips.all()).entries()) {
    const name = (await chip.innerText()).trim()
    const edit = headings
      .nth(index)
      .getByRole('button', { name: `Bearbeiten: ${name} 55–90`, exact: true })
    await expect(edit).toBeInViewport({ ratio: 1 })
    const rect = (await edit.boundingBox())!
    expect(rect.width).toBeGreaterThanOrEqual(44)
    expect(rect.height).toBeGreaterThanOrEqual(44)
  }
  await expectNoHorizontalOverflow(page)
  const middle = (await chips.nth(1).innerText()).trim()
  await page.setViewportSize({ width: 568, height: 320 })
  await headings.nth(1).getByRole('button').tap()
  await expect(view).toHaveCount(0)
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText(middle)
  await expect(page.getByTestId('mode-edit')).toHaveAttribute('aria-pressed', 'true')
  await expectNoHorizontalOverflow(page)
})
