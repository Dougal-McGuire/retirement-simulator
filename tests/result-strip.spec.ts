import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  openSection,
  expectNoHorizontalOverflow,
  readPersistedState,
  showCanvas,
} from './helpers/workspace'

test.use({ hasTouch: true })

const figure = (page: Page) => page.getByTestId('result-dock').locator('.ws-dock-lasts')
const trigger = (page: Page) => page.getByTestId('change-menu-trigger')

async function ready(page: Page) {
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  await expect(page.getByTestId('end-assets-delta')).toBeVisible()
}

async function checkDock(page: Page) {
  const dock = page.getByTestId('result-dock')
  await expect(figure(page)).toBeInViewport({ ratio: 0.99 })
  await expect(trigger(page)).toBeInViewport({ ratio: 0.99 })
  const fit = await dock.evaluate((el) => {
    const box = (selector: string) => el.querySelector(selector)!.getBoundingClientRect()
    const menu = el.querySelector('[data-testid="change-menu-trigger"]')!
    const rect = menu.getBoundingClientRect()
    const duration = box('.ws-dock-lasts')
    const result = box('.ws-dock-end')
    const chart = box('.ws-dock-chart')
    const separate = (a: DOMRect, b: DOMRect) =>
      a.right <= b.left + 1 ||
      b.right <= a.left + 1 ||
      a.bottom <= b.top + 1 ||
      b.bottom <= a.top + 1
    const hits = [rect.left + 3, rect.right - 3].every((x) =>
      [rect.top + 3, rect.bottom - 3].every((y) => menu.contains(document.elementFromPoint(x, y)))
    )
    return {
      reachable: hits && rect.width >= 44 && rect.height >= 44,
      separate:
        [rect, result, chart].every((box) => separate(box, duration)) && separate(rect, chart),
      fits:
        el.scrollWidth - el.clientWidth <= 1 &&
        duration.left >= 0 &&
        duration.right <= el.getBoundingClientRect().right + 1,
    }
  })
  expect(fit).toEqual({ reachable: true, separate: true, fits: true })
  await expectNoHorizontalOverflow(page)
}

async function checkListTargets(page: Page) {
  const list = page.getByTestId('change-menu')
  await expect(list.getByTestId('change-chip')).toHaveCount(1)
  // The dialog may be present but painted behind the phone or tablet editor.
  await expect
    .poll(() =>
      list.locator('button').evaluateAll((buttons) =>
        buttons.every((button) => {
          const r = button.getBoundingClientRect()
          return button.contains(
            document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          )
        })
      )
    )
    .toBe(true)
}

test('small phones keep the duration and both changes visible while editing, with a separate quick list and review', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/de/simulation')
  const lasts = figure(page)
  const menu = trigger(page)
  await expect(lasts).toBeVisible()
  await nudgeLever(page)
  await ready(page)
  await expect(lasts.locator('.ws-dock-until')).toHaveText('bis 90+')
  await checkDock(page)
  await expect(page.getByTestId('success-delta')).toBeVisible()
  const marker = page.getByTestId('bar-dirty')
  await expect(marker).toHaveText('1 Änderung')
  await expect(menu).toHaveAccessibleName('1 Änderung')
  await expect(menu).toHaveAccessibleDescription(/einzeln/)
  await expect(menu).not.toContainText(/1 Änd/)
  await menu.tap()
  await checkListTargets(page)
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await marker.tap()
  await expect(page.getByTestId('draft-review')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(marker).toBeFocused()
  await checkDock(page)
  await menu.tap()
  await checkListTargets(page)
  await page.getByTestId('change-menu').getByTestId('change-revert').tap()
  await expect(menu).toHaveCount(0)
  await expect(lasts).toBeVisible()
  expect((await readPersistedState(page))?.draft).toBeNull()
})

test('the quick changes list stays above tablet Inputs for both jumping and undoing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  const slider = await nudgeLever(page)
  await ready(page)
  const list = page.getByTestId('change-menu')
  const menu = trigger(page)
  await menu.tap()
  await checkListTargets(page)
  await list.getByTestId('change-jump').tap()
  await expect(slider).toBeFocused()
  await expect(page.getByTestId('edit-panel-toggle')).toHaveAttribute('aria-expanded', 'true')
  await menu.tap()
  await checkListTargets(page)
  await list.getByTestId('change-revert').tap()
  await expect(menu).toHaveCount(0)
  await expect(slider).toHaveAttribute('aria-valuenow', '60')
  await expectNoHorizontalOverflow(page)
})

test('the tablet retains the median age beside the miniature chart and keeps the chart still after an edit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openSection(page, 'cashflow')
  await expect(figure(page)).toBeVisible()
  const chart = page.getByTestId('dock-chart')
  // A visible dock can still be sliding into place. Compare exact chart
  // coordinates only once the initial transition from Results has ended.
  const dock = page.getByTestId('result-dock')
  await expect(dock).toHaveAttribute('data-pinned', 'true')
  await expect(dock).toHaveCSS('transform', 'none')
  const saved = await chart.boundingBox()
  await nudgeLever(page)
  await ready(page)
  await checkDock(page)
  expect(await chart.boundingBox()).toEqual(saved)
  await expect(trigger(page)).toHaveAccessibleName('1 change')
  await expect(trigger(page)).toHaveAccessibleDescription(/one change/)
  await trigger(page).tap()
  await expect(page.getByTestId('change-menu-review')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await page.getByTestId('command-save').click()
  await expect(trigger(page)).toHaveCount(0)
  await expect(figure(page)).toBeVisible()
  expect(await chart.boundingBox()).toEqual(saved)
})

test('three-digit horizons, large balances and long German deltas fit between 320 and 1920 pixels', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  const end = page.locator('#editor-endAge')
  await end.fill('105')
  await end.press('Enter')
  // The monetary delta compares plans ending at the same age.
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('bar-saved')).toBeVisible()
  await nudgeLever(page)
  const pension = page.locator('#editor-legalRetirementAge')
  await pension.fill('68')
  await pension.press('Enter')
  await openPanel(page, 'savings')
  const deposit = page.locator('#editor-annualSavings')
  await deposit.fill('800000')
  await deposit.press('Enter')
  await ready(page)
  await openSection(page, 'cashflow')
  await expect(page.getByTestId('end-assets-delta')).toContainText('Mio')
  await expect(trigger(page)).toHaveAccessibleName('3 Änderungen')
  for (const [width, height] of [
    [1920, 970],
    [1366, 860],
    [1180, 834],
    [1024, 768],
    [820, 1180],
    [761, 800],
    [568, 320],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    await showCanvas(page)
    await expect(
      figure(page).locator(height === 320 || width <= 760 ? '.ws-dock-until' : '.ws-dock-age')
    ).toContainText('105+')
    await checkDock(page)
  }
  await trigger(page).tap()
  await expect(page.getByTestId('change-menu').getByTestId('change-chip')).toHaveCount(3)
  await expectNoHorizontalOverflow(page)
})
