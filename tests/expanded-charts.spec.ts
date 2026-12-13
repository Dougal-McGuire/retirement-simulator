import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  nudgeLever,
  test,
} from './helpers/workspace'

test.use({ hasTouch: true })
type View = 'fan' | 'corridor'

function graph(page: Page, view: View) {
  const card = page.getByTestId(view === 'fan' ? 'fan-chart' : 'spending-corridor-chart')
  return {
    card,
    dialog: page.getByTestId('expanded-chart'),
    expand: card.getByTestId(view + '-expand'),
    picker: card.getByRole('combobox'),
    plot: card.getByRole('slider').first(),
    table: card.getByTestId(view + '-table'),
    toggle: card.getByTestId(view + '-table-toggle'),
    options: card.getByTestId(view + '-options-trigger'),
    menu: card.getByTestId(view + '-options'),
    cashflow: card.getByTestId(view === 'fan' ? 'year-cashflow' : 'corridor-cashflow'),
  }
}

test('the expanded asset view keeps the selected age, zoom, saved line and keyboard focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await nudgeLever(page)
  const { card, dialog, expand, picker, plot, table, toggle, options, menu } = graph(page, 'fan')
  await expect(card.getByTestId('fan-ghost')).toHaveCount(1)
  await picker.selectOption('72')
  const before = await plot.boundingBox()
  const origin = await page.evaluate(() => window.scrollY)
  await expect(expand).toHaveAccessibleName('Vermögen vergrößern')
  await expand.press('Enter')
  await expect(dialog).toHaveAccessibleName('Vermögen')
  await expect(expand).toBeFocused()
  await expect(card.getByTestId('fan-ghost')).toHaveCount(1)
  await expect(picker).toHaveValue('72')
  await expect(plot).toBeInViewport({ ratio: 1 })
  const after = await plot.boundingBox()
  expect(after!.width).toBeGreaterThan(before!.width * 1.5)
  expect(after!.height).toBeGreaterThan(before!.height * 1.5)
  await options.click()
  await menu.getByRole('slider').first().press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(options).toBeFocused()
  await expect(dialog).toBeVisible()
  await expect(plot).toHaveAttribute('aria-valuemin', '56')
  await plot.press('ArrowRight')
  await expect(picker).toHaveValue('73')
  await toggle.click()
  await expect(table.locator('tr[aria-current="true"]')).toContainText('73')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(expand).toBeFocused()
  await expect(picker).toHaveValue('73')
  await expect(table.locator('tr[aria-current="true"]')).toBeInViewport()
  await toggle.click()
  await expect(plot).toHaveAttribute('aria-valuemin', '56')
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - origin)).toBeLessThan(3)
  await expectNoHorizontalOverflow(page)
})

for (const view of ['fan', 'corridor'] as const) {
  test(
    'landscape fits the ' + view + ' plot, values and controls and opens the ledger at that age',
    async ({ page }) => {
      await page.setViewportSize({ width: 568, height: 320 })
      await gotoWorkspace(page, view === 'fan' ? '/en/simulation' : '/en/simulation#withdrawal')
      const { card, dialog, expand, picker, plot, table, toggle, options, menu, cashflow } = graph(
        page,
        view
      )
      await expect(expand).toBeVisible()
      await expand.tap()
      await expect(dialog).toBeVisible()
      for (const control of [plot, expand, options, picker, cashflow]) {
        await expect(control).toBeInViewport({ ratio: 0.99 })
      }
      await options.tap()
      await expect(menu).toBeInViewport({ ratio: 0.99 })
      await menu.getByRole('slider').first().press('ArrowRight')
      await options.tap()
      await expect(menu).toHaveCount(0)
      await picker.selectOption('86')
      await expect(plot).toHaveAttribute('aria-valuenow', '86')
      await toggle.tap()
      await expect(table.locator('tr[aria-current="true"]')).toBeInViewport({ ratio: 0.99 })
      await expect(expand).toBeInViewport({ ratio: 1 })
      await table.locator('tr[aria-current="true"] button').press('ArrowDown')
      await expect(picker).toHaveValue('87')
      await toggle.tap()
      await expect(plot).toHaveAttribute('aria-valuenow', '87')
      await expect(card).toHaveCount(1)
      await expectNoHorizontalOverflow(page)
      await cashflow.tap()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByTestId('cashflow-year-select')).toHaveValue('87')
      await expect(page).toHaveURL(/#cashflow$/)
      await expect(page.locator('#cashflow')).toBeInViewport()
      await expectNoHorizontalOverflow(page)
    }
  )
}

test('rotate an enlarged spending table, close it and keep the new age and scale in the plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { dialog, card, expand, picker, plot, toggle, table } = graph(page, 'corridor')
  await expect(expand).toHaveAccessibleName('Entnahmekorridor vergrößern')
  await picker.selectOption('74')
  await card.getByTestId('corridor-clipped').click()
  await toggle.click()
  await expect(toggle).toHaveAccessibleName('Entnahmekorridor als Diagramm anzeigen')
  const funding = card.getByRole('button', { name: 'Finanzierung', exact: true })
  await funding.tap()
  await expect(funding).toHaveAttribute('aria-pressed', 'true')
  await expand.click()
  await expect(dialog).toHaveAccessibleName('Entnahmekorridor')
  await expect(funding).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog).toBeInViewport({ ratio: 1 })
  const selected = table.locator('tr[aria-current="true"]')
  await expect(selected).toBeInViewport({ ratio: 0.99 })
  await selected.getByRole('button').press('End')
  await expect(picker).toHaveValue('90')
  await page.setViewportSize({ width: 740, height: 320 })
  await expect(selected).toBeInViewport({ ratio: 0.99 })
  await expect(expand).toBeInViewport({ ratio: 0.99 })
  await expectNoHorizontalOverflow(page)
  await expand.tap()
  await expect(dialog).toHaveCount(0)
  await expect(expand).toBeFocused()
  await expect(expand).toBeInViewport({ ratio: 0.99 })
  await expect(picker).toHaveValue('90')
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(funding).toHaveAttribute('aria-pressed', 'true')
  await toggle.tap()
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await expect(card.getByTestId('corridor-clipped')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('while enlarged, tapping an age or using Tab stays with the chart and Escape restores the plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await gotoWorkspace(page)
  const { expand, dialog, plot, picker, card } = graph(page, 'fan')
  await expect(expand).toBeVisible()
  await expand.tap()
  await expect(dialog).toBeVisible()
  await expect(expand).toBeFocused()
  const bounds = await plot.boundingBox()
  await page.touchscreen.tap(bounds!.x + bounds!.width * 0.8, bounds!.y + bounds!.height * 0.5)
  await expect(picker).toHaveValue('83')
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(expand).toBeFocused()
  await expect(picker).toHaveValue('83')
  await expect(card).toHaveCount(1)
  await expect(page.getByTestId('bar-dirty')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('the return button stays in reach when reading the spending notes on a short screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  const { card, dialog, expand, options, menu } = graph(page, 'corridor')
  await expand.tap()
  const notes = card.locator('details', { has: page.getByText('Zahlen erklärt', { exact: true }) })
  await notes.locator('summary').tap()
  await expect(notes.locator('p').last()).toBeInViewport({ ratio: 0.99 })
  await expect(expand).toBeInViewport({ ratio: 1 })
  await options.tap()
  await expect(menu).toBeInViewport({ ratio: 0.99 })
  await page.keyboard.press('Escape')
  await expect(options).toBeFocused()
  await expand.tap()
  await expect(dialog).toHaveCount(0)
  await expect(expand).toBeFocused()
  await expectNoHorizontalOverflow(page)
})
