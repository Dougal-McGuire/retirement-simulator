import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function flows(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, '/de/simulation#cashflow')
  const id = (key: string) => page.getByTestId(key)
  const year = id('cashflow-year-select')
  const root = id('cashflow-ledger')
  await year.selectOption('68')
  await id('cashflow-expand-all').tap()
  await expect(id('cashflow-expand-all')).toHaveAttribute('data-state', 'open')
  const item = id('cashflow-table').getByRole('button', {
    name: 'Lebensmittel – im Plan bearbeiten',
  })
  const targets = () =>
    root.evaluate((el) =>
      Array.from(el.querySelectorAll<HTMLElement>('button,select,summary'))
        .filter(
          (n) => n.offsetWidth && n.offsetHeight && (n.offsetWidth < 44 || n.offsetHeight < 44)
        )
        .map((n) => n.getAttribute('data-testid') || n.className || n.tagName)
    )
  return { id, year, root, item, targets }
}

test('the whole item, including dates and share, opens the matching input and Escape returns to it', async ({
  page,
}) => {
  const { id, year, item, targets } = await flows(page, 1194, 834)
  const previous = await readPersistedState(page)
  expect(await targets()).toEqual([])
  await expect(item).toHaveAccessibleDescription(/Gesamter Plan.*Monatlich/)
  // Tap the description itself, even when it wraps. The accessible
  // name stays the item and its action, as for the original link.
  const position = await item.evaluate((button) => {
    const rect = button.getBoundingClientRect()
    const detail = document
      .getElementById(button.getAttribute('aria-describedby')!)!
      .getBoundingClientRect()
    return {
      x: detail.left + detail.width / 2 - rect.left,
      y: detail.top + detail.height / 2 - rect.top,
    }
  })
  await item.tap({ position })
  const food = id('cashflow-row-food')
  await expect(food.locator('[data-row-action=edit]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(item).toBeFocused()
  await expect(item).toBeInViewport()
  await expect(year).toHaveValue('68')
  expect(await readPersistedState(page)).toEqual(previous)
})

test('cash-flow touch targets keep their size across narrow phones, including the yearly controls and edit pencils', async ({
  page,
}) => {
  const { id, year, root, targets } = await flows(page, 320, 740)
  for (const width of [320, 375, 390, 568, 760, 1194]) {
    await page.setViewportSize({ width, height: width === 568 ? 320 : 740 })
    await expect.poll(targets).toEqual([])
    const over = await root.evaluate((el) =>
      Array.from(
        el.querySelectorAll<HTMLElement>(
          '.ws-flowtable-wrap,.ws-flowtable td,.ws-flowtable th,.cf-pick-year,.cf-jumps,.cf-choose,.ws-year-picker'
        )
      )
        .filter((n) => n.offsetWidth && n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.className || n.innerText)
    )
    expect(over).toEqual([])
    await expectNoHorizontalOverflow(page)
  }
  await page.setViewportSize({ width: 320, height: 740 })
  await id('cashflow-pension').tap()
  await expect(year).toHaveValue('67')
  await root.getByTestId('next-year').tap()
  await expect(year).toHaveValue('68')
  await id('cashflow-sum').tap()
  await expect(year).toHaveValue('retirement')
  await expect.poll(targets).toEqual([])
  await expectNoHorizontalOverflow(page)
})

test('Enter after a ledger shortcut edits the item and leaves its switch on', async ({ page }) => {
  const { id, item } = await flows(page, 1194, 834)
  const previous = await readPersistedState(page)
  const food = id('cashflow-row-food')
  await item.press('Enter')
  await expect(food.locator(':focus')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.locator('#cashflow-name-food')).toBeVisible()
  await expect(page.locator('#cashflow-name-food')).toHaveValue('Lebensmittel')
  await page.keyboard.press('Escape')
  await expect(id('cashflow-switch-food')).toHaveAttribute('aria-checked', 'true')
  expect(await readPersistedState(page)).toEqual(previous)
})
