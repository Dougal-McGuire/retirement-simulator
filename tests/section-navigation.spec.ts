import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  groupHeader,
  openPanel,
  openSection,
  sectionHeading,
  test,
  waitForResults,
  waitForScrollSettled,
} from './helpers/workspace'

const links = ['result', 'cashflow', 'withdrawal', 'levers'] as const
const tab = (page: Page, id: (typeof links)[number]) => page.getByTestId(`section-link-${id}`)

for (const width of [390, 1024, 1366]) {
  test(`native section jumps at ${width}px keep the navigation and heading within reach`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await gotoWorkspace(page, '/de/simulation#result')
    for (const id of links) {
      await openSection(page, id)
      // Safari can finish its fragment navigation after the initial render.
      await page
        .locator(`#${id}`)
        .evaluate((node) => node.scrollIntoView({ block: 'start', behavior: 'instant' }))
      await waitForScrollSettled(page)
      expect(await page.evaluate(() => window.scrollY), id).toBe(0)
      await expect(tab(page, id)).toBeInViewport({ ratio: 1 })
      const top = (await page.locator(`#${id}`).boundingBox())!.y
      const chrome = await page
        .locator('[data-sticky-chrome=true]')
        .evaluateAll((nodes) =>
          Math.max(
            0,
            ...nodes.map((node) =>
              getComputedStyle(node).visibility === 'hidden'
                ? 0
                : node.getBoundingClientRect().bottom
            )
          )
        )
      expect(top).toBeGreaterThanOrEqual(chrome - 1)
    }
  })
}

test('phone destinations fit, stay reachable below a long ledger and allow a second tap to return to its start', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const bar = page.getByTestId('mode-bar')
  await expect(bar.getByRole('link')).toHaveCount(4)
  const chart = page.getByTestId('fan-chart')
  const dock = page.getByTestId('result-dock')
  const box = (await dock.boundingBox())!
  expect((await chart.boundingBox())!.y - box.y - box.height).toBeLessThanOrEqual(20)
  await tab(page, 'cashflow').click()
  const age = page.getByTestId('cashflow-year-select')
  await age.selectOption('68')
  await page.evaluate(() =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  )
  await waitForScrollSettled(page)
  const deep = await page.evaluate(() => window.scrollY)
  expect(deep).toBeGreaterThan(500)
  for (const action of await bar.locator('a,button').all()) {
    await expect(action).toBeInViewport({ ratio: 1 })
    const rect = (await action.boundingBox())!
    expect(rect.width).toBeGreaterThanOrEqual(44)
    expect(rect.height).toBeGreaterThanOrEqual(44)
    expect(await action.evaluate((el) => el.clientWidth >= el.scrollWidth)).toBe(true)
  }
  await page.getByTestId('mode-edit').click()
  await expect(page.getByTestId('edit-panel')).toBeVisible()
  await tab(page, 'cashflow').click()
  await expect(age).toHaveValue('68')
  await expect(tab(page, 'cashflow')).toBeFocused()
  await waitForScrollSettled(page)
  expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(deep, 0)
  await tab(page, 'cashflow').click()
  await expect(sectionHeading(page, 'cashflow')).toBeFocused()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await expect(age).toHaveValue('68')
  await expectNoHorizontalOverflow(page)
})

test('a direct jump out of Inputs clears the editor link and retains the pending item', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#assumptions:flows')
  await expect(groupHeader(page, 'flows')).toBeFocused()
  await page.getByTestId('cashflow-row-food').locator('[data-row-action=edit]').click()
  const name = page.locator('#cashflow-name-food')
  await name.fill('Weekend groceries')
  const bar = page.getByTestId('mode-bar')
  await expect(bar.getByRole('link')).toHaveCount(4)
  await tab(page, 'withdrawal').click()
  await expect(sectionHeading(page, 'withdrawal')).toBeFocused()
  await expect(page).toHaveURL(/#withdrawal$/)
  await expect(page.getByTestId('mode-edit')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByTestId('bar-pending-flow')).toBeVisible()
  await openPanel(page, 'flows')
  await expect(name).toHaveValue('Weekend groceries')
  await name.press('Escape')
  const discard = page.getByRole('dialog', { name: 'Apply this item?' })
  await discard.getByRole('button', { name: 'Discard', exact: true }).click()
  await tab(page, 'result').click()
  await expect(page).toHaveURL(/#result$/)
  await page.reload()
  await waitForResults(page)
  await expect(page.getByTestId('edit-panel')).toBeHidden()
  await expect(tab(page, 'result')).toHaveAttribute('aria-current', 'location')
  await expectNoHorizontalOverflow(page)
})

test('deep links keep the open group across reloads until the reader returns to the chart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation#cashflow:savings')
  await expect(groupHeader(page, 'savings')).toBeFocused()
  await expect(page).toHaveURL(/#cashflow:savings$/)
  await page.reload()
  await waitForResults(page)
  await expect(groupHeader(page, 'savings')).toBeFocused()
  await tab(page, 'cashflow').click()
  await expect(page).toHaveURL(/#cashflow$/)
  await expect(tab(page, 'cashflow')).toHaveAttribute('aria-current', 'location')
  await page.reload()
  await waitForResults(page)
  await expect(page.getByTestId('edit-panel')).toBeHidden()
  await expect(tab(page, 'cashflow')).toHaveAttribute('aria-current', 'location')
})

for (const width of [390, 844, 1366]) {
  test(`F6 returns to the section being read at ${width}px and stays out of dialogs`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await gotoWorkspace(page)
    await openSection(page, 'cashflow')
    await page.keyboard.press('F6')
    await expect(page.getByTestId('edit-panel-title')).toBeFocused()
    await page.keyboard.press('F6')
    await expect(sectionHeading(page, 'cashflow')).toBeFocused()
    await expect(tab(page, 'cashflow')).toHaveAttribute('aria-current', 'location')
    await page.getByTestId('dashboard-tools').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('F6')
    await expect(dialog.locator(':focus')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
  })
}

test('the phone bar takes you from a comparison straight to one section or to Inputs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation#compare')
  const compare = page.getByTestId('compare-view')
  await expect(compare).toBeVisible()
  await tab(page, 'withdrawal').click()
  await expect(compare).toHaveCount(0)
  await expect(sectionHeading(page, 'withdrawal')).toBeFocused()
  await expect(page).toHaveURL(/#withdrawal$/)
  await page.evaluate(() => {
    window.location.hash = 'compare'
  })
  await expect(compare).toBeVisible()
  await page.getByTestId('mode-edit').click()
  await expect(compare).toHaveCount(0)
  await expect(page.getByTestId('edit-panel-title')).toBeFocused()
  await expect(page.getByTestId('mode-edit')).toHaveAttribute('aria-pressed', 'true')
  await expectNoHorizontalOverflow(page)
})

for (const [width, height] of [
  [568, 320],
  [667, 375],
  [844, 390],
]) {
  test(`short screens at ${width}×${height} keep the edited item and save controls usable`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await gotoWorkspace(page, '/de/simulation')
    await openPanel(page, 'person')
    const step = page.getByTestId('editor-retirementAge-increase')
    await step.click()
    const save = page.getByTestId('command-save')
    await expect(save).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('success-pill')).toBeInViewport({ ratio: 1 })
    const body = page.locator('.ws-panel-body')
    await expect.poll(() => body.evaluate((el) => el.clientHeight)).toBeGreaterThanOrEqual(100)
    await openPanel(page, 'flows')
    await page.getByTestId('cashflow-row-food').locator('[data-row-action=edit]').click()
    const name = page.locator('#cashflow-name-food')
    await expect(name).toBeFocused()
    const painted = () =>
      name.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [r.top + 3, r.bottom - 3].every(
          (y) => document.elementFromPoint(r.left + r.width / 2, y) === el
        )
      })
    await expect.poll(painted).toBe(true)
    await name.fill('Lebensmittel für zwei')
    await name.press('Tab')
    await expect(page.locator('#cashflow-amount-food')).toBeFocused()
    await page.locator('#cashflow-amount-food').fill('835')
    await save.click()
    await expect(page.getByTestId('cashflow-row-food')).toContainText('835')
    await expect(page.getByTestId('cashflow-row-food')).toContainText('Lebensmittel für zwei')
    await expectNoHorizontalOverflow(page)
  })
}

test('rotating a phone while typing keeps the item open, in view and editable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation#cashflow:flows')
  await expect(groupHeader(page, 'flows')).toBeFocused()
  await page.getByTestId('cashflow-row-food').locator('[data-row-action=edit]').click()
  const name = page.locator('#cashflow-name-food')
  await name.fill('Einkauf')
  for (const [width, height] of [
    [844, 390],
    [390, 844],
    [667, 375],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('.ws-page')).toHaveAttribute(
      'data-panel-mode',
      width > 760 ? 'drawer' : 'sheet'
    )
    await expect(name).toBeVisible()
    await expect(name).toBeFocused()
    await expect
      .poll(() =>
        name.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return [rect.top + 2, rect.bottom - 2].every(
            (y) => document.elementFromPoint(rect.left + rect.width / 2, y) === el
          )
        })
      )
      .toBe(true)
    await expect(name).toHaveValue('Einkauf')
    await expect(page.getByTestId('section-index')).toHaveCount(1)
    await expectNoHorizontalOverflow(page)
  }
  await name.press('End')
  await name.pressSequentially(' im Markt')
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('cashflow-row-food')).toContainText('Einkauf im Markt')
  await tab(page, 'cashflow').click()
  await expect(page.getByTestId('edit-panel')).toBeHidden()
  await expect(page).toHaveURL(/#cashflow$/)
})

test('plan name, review and save are separate targets even at the tightest phone and tablet widths', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  await page.getByTestId('editor-retirementAge-increase').click()
  const plan = page.getByTestId('plan-menu-trigger')
  const name = plan.locator('.workspace-plan-trigger-name')
  const marker = page.getByTestId('bar-dirty')
  await expect(marker).toBeVisible()
  for (const width of [320, 761, 768, 820, 999, 1000, 1180]) {
    await page.setViewportSize({ width, height: 740 })
    await expect.poll(() => name.evaluate((el) => el.clientWidth >= el.scrollWidth)).toBe(true)
    if (width > 760) {
      const label = (await plan.boundingBox())!
      const review = (await marker.boundingBox())!
      expect(label.x + label.width).toBeLessThanOrEqual(review.x - 4)
    }
    await expect(page.getByTestId('command-save')).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
  }
})

test('changing between bottom and top navigation settles without a resize loop', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation')
  for (const [width, height] of [
    [760, 844],
    [761, 320],
    [390, 844],
    [844, 390],
    [390, 844],
    [1366, 890],
    [390, 844],
    [1179, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(tab(page, 'result')).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('section-index')).toHaveCount(1)
    await expectNoHorizontalOverflow(page)
  }
  expect(errors).toEqual([])
})

test('a repeated settings link still opens when the browser already shows the section URL on close', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal:rule')
  const header = groupHeader(page, 'rule')
  await expect(header).toBeFocused()
  await expect(page.locator('#planner-dsCeilingRate-input')).toBeVisible()
  // The router can finish a previous URL replacement after a native hash
  // jump. The section URL then matches the close action before the click.
  // A replaceState does not dispatch a new navigation event.
  await page.evaluate(() => window.history.replaceState(window.history.state, '', '#withdrawal'))
  await expect(page).toHaveURL(/#withdrawal$/)
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  await header.click()
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await page.evaluate(() => {
    window.location.hash = '#withdrawal:rule'
  })
  await expect(page).toHaveURL(/#withdrawal:rule$/)
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  await expect(header).toBeFocused()
  await expect(page.locator('#planner-dsCeilingRate-input')).toBeVisible()
})
