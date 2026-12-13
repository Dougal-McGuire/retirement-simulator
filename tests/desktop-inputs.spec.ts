import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  groupHeader,
  openPanel,
  readPersistedState,
  nudgeLever,
} from './helpers/workspace'

function pane(page: Page) {
  const toggle = page.getByTestId('edit-panel-toggle')
  const body = page.locator('#edit-panel-body')
  const open = async (expanded: boolean) => {
    await expect(toggle).toHaveAttribute('aria-expanded', String(expanded))
    await expect(toggle).toBeInViewport({ ratio: 0.99 })
    if (expanded) await expect(body).toBeVisible()
    else await expect(body).toBeHidden()
  }
  return { toggle, body, open }
}

test('the 1194px iPad can give all five strategies the width of the plan without losing the selected age or edit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { toggle, open } = pane(page)
  await open(true)
  await nudgeLever(page)
  await page.getByTestId('withdrawal-tab-compare').click()
  const table = page.getByTestId('strategy-compare-table')
  const age = page.getByTestId('strategy-compare-age')
  await expect(table).toHaveAttribute('aria-busy', 'false')
  await age.selectOption('75')
  const before = await readPersistedState(page)
  const originalTable = (await table.boundingBox())!.width
  const results = table.locator('tbody tr [data-column="success"] strong')
  const values = await results.allTextContents()
  expect(values).toHaveLength(5)
  await toggle.click()
  await open(false)
  await expect
    .poll(async () => (await table.boundingBox())!.width - originalTable)
    .toBeGreaterThan(380)
  await expect(age).toHaveValue('75')
  expect(await results.allTextContents()).toEqual(values)
  await expect(table.getByTestId('strategy-compare-row').last()).toBeInViewport({ ratio: 0.98 })
  await expect(page.getByTestId('success-delta')).toBeInViewport()
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('withdrawal-rule-link').click()
  await open(true)
  await expect(groupHeader(page, 'rule')).toBeFocused()
  await page.keyboard.press('Escape')
  await open(false)
  await expect(page.getByTestId('withdrawal-rule-link')).toBeFocused()
  await expect(age).toHaveValue('75')
  await toggle.click()
  await open(true)
  await expect.poll(async () => (await table.boundingBox())!.width).toBeCloseTo(originalTable, 0)
  expect(await readPersistedState(page)).toEqual(before)
})

test('folding the desktop sidebar preserves the scroll position, sample label and access by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await gotoWorkspace(page, '/en/simulation')
  const { toggle, open, body } = pane(page)
  await open(true)
  const sample = page.getByRole('link', { name: /Example.*Enter data/ })
  await expect(sample).toHaveCount(1)
  await expect
    .poll(() =>
      sample
        .locator('span')
        .evaluate((el) =>
          Math.round(
            el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)
          )
        )
    )
    .toBe(1)
  await page.getByTestId('group-jump').click()
  await page.getByTestId('jump-market').click()
  await expect(groupHeader(page, 'market')).toBeFocused()
  const top = () => body.evaluate((el) => el.scrollTop)
  await expect.poll(top).toBeGreaterThan(100)
  const position = await top()
  const current = await readPersistedState(page)
  const chart = page.getByTestId('fan-chart')
  const slider = chart.getByRole('slider', { name: /Assets/i })
  const age = await slider.getAttribute('aria-valuenow')
  await toggle.press('Enter')
  await open(false)
  await expect(toggle).toBeFocused()
  await expect(sample).toHaveCount(1)
  await expect(sample).toBeInViewport({ ratio: 0.99 })
  await expect(sample).toHaveAttribute('href', '/en/setup')
  await expect(slider).toHaveAttribute('aria-valuenow', age!)
  await expect(chart).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await toggle.press('Space')
  await open(true)
  await expect(toggle).toBeFocused()
  await expect.poll(top).toBeCloseTo(position, 0)
  await expect(groupHeader(page, 'market')).toBeInViewport()
  await toggle.press('Enter')
  await open(false)
  await slider.press('F6')
  await open(true)
  await expect(page.getByTestId('edit-panel-title')).toBeFocused()
  await page.keyboard.press('F6')
  await expect(page.locator('#result-title')).toBeFocused()
  expect(await readPersistedState(page)).toEqual(current)
})

test('a folded invalid expense stays editable and Save brings it back for correction before writing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  const { toggle, open } = pane(page)
  await openPanel(page, 'flows')
  await page
    .getByTestId('cashflow-row-food')
    .getByRole('button', { name: /^Edit:/ })
    .click()
  const field = page.locator('#cashflow-amount-food')
  await field.fill('0')
  const edit = await readPersistedState(page)
  await toggle.click()
  await open(false)
  await page.getByTestId('command-save').click()
  await open(true)
  await expect(field).toBeFocused()
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toBeInViewport({ ratio: 0.99 })
  expect(await readPersistedState(page)).toEqual(edit)
  await field.fill('912')
  await toggle.click()
  await open(false)
  await page.getByTestId('command-save').click()
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({
      storedPlan: {
        retirementAge: 61,
        cashFlows: expect.arrayContaining([expect.objectContaining({ id: 'food', amount: 912 })]),
      },
      draft: null,
    })
  await open(false)
  await expectNoHorizontalOverflow(page)
})

test('rotating an iPad remembers the chosen width on return and retains the selected year', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const { toggle, open } = pane(page)
  const panel = page.getByTestId('edit-panel')
  const chart = page.getByTestId('fan-chart')
  const slider = chart.getByRole('slider')
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuenow', '61')
  await toggle.click()
  await open(false)
  const rotate = async () => {
    await page.setViewportSize({ width: 834, height: 1194 })
    await expect(panel).toHaveAttribute('data-mode', 'drawer')
    await open(false)
    await page.setViewportSize({ width: 1194, height: 834 })
    await expect(panel).toHaveAttribute('data-mode', 'docked')
  }
  await rotate()
  await open(false)
  await expect(slider).toHaveAttribute('aria-valuenow', '61')
  await toggle.click()
  await open(true)
  await rotate()
  await open(true)
  await expect(slider).toHaveAttribute('aria-valuenow', '61')
  await expectNoHorizontalOverflow(page)
})

test('folding the smaller tablet drawer and reopening it keeps the same controls under the header', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page, '/de/simulation')
  const { toggle, open, body } = pane(page)
  await open(true)
  await page.getByTestId('group-jump').click()
  await page.getByTestId('jump-market').click()
  const header = groupHeader(page, 'market')
  await expect(header).toBeFocused()
  const top = () => body.evaluate((el) => el.scrollTop)
  await expect.poll(top).toBeGreaterThan(100)
  const position = await top()
  await toggle.click()
  await open(false)
  await toggle.click()
  await open(true)
  await expect.poll(top).toBeCloseTo(position, 0)
  await expect(header).toBeInViewport()
  await expectNoHorizontalOverflow(page)
})
