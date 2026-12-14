import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function ledger(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#cashflow`)
  const id = (key: string) => page.getByTestId(key)
  const year = id('cashflow-year-select'),
    figure = id('cashflow-sankey')
  const diagram = figure.locator('.ws-sankey-frame')
  const table = id('cashflow-table')
  await year.selectOption('68')
  await expect(table).toBeVisible()
  const pair = async () =>
    await table.evaluate((el) => {
      const f = el.closest('.ws-cashflow')!.querySelector('figure')!.getBoundingClientRect()
      const table = el.parentElement!.getBoundingClientRect()
      // The figure sticks under the header while the table continues
      // scrolling. Compare the table with the start of the grid row.
      const start = el.closest('.cf-detail')?.getBoundingClientRect().top ?? f.top
      return f.right + 8 <= table.left && Math.abs(start - table.top) < 2
    })
  const fits = async () =>
    expect
      .poll(() =>
        table.evaluate((el) => {
          const wrap = el.parentElement!
          return wrap.scrollWidth <= wrap.clientWidth + 1
        })
      )
      .toBe(true)
  return { id, year, figure, diagram, table, pair, fits }
}

test('the wide diagram stays beside the rows it highlights down to the last line', async ({
  page,
}) => {
  const { id, year, figure, diagram, table, pair, fits } = await ledger(page, 'de', 1920, 1080)
  const saved = await readPersistedState(page)
  await expect.poll(pair).toBe(true)
  await expect(diagram).toHaveAttribute('data-layout', 'sankey')
  await id('cashflow-expand-all').click()
  const item = table.locator('tr[data-row="baselineSpending:food"]')
  await expect(item).toBeVisible()
  await fits()
  await table
    .locator('tr[data-kind=net]')
    .last()
    .evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }))
  await expect(figure).toBeInViewport({ ratio: 0.99 })
  await item.hover()
  await expect(diagram.locator('[data-node="withdrawal"]')).toHaveAttribute('opacity', '0.45')
  await expect(diagram.locator('[data-node="baselineSpending:food"]')).toHaveAttribute(
    'opacity',
    '1'
  )
  await expect(diagram).toBeInViewport({ ratio: 0.99 })
  await year.selectOption('70')
  await expect(table.locator('caption')).toContainText('70')
  await expect(item).toBeVisible()
  await expectNoHorizontalOverflow(page)
  expect(await readPersistedState(page)).toEqual(saved)
})

test('folding the inputs makes room for a second column and keeps the expanded items and year on rotation', async ({
  page,
}) => {
  const { id, year, diagram, table, pair, fits } = await ledger(page, 'en', 1194, 834)
  const toggle = id('edit-panel-toggle')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.tap()
  await expect.poll(pair).toBe(false)
  const open = id('cashflow-toggle-baselineSpending')
  await open.tap()
  await expect(open).toHaveAttribute('aria-expanded', 'true')
  await toggle.tap()
  await expect.poll(pair).toBe(true)
  const inView = () =>
    expect
      .poll(() =>
        open.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          const mid = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          return rect.top >= 0 && rect.bottom <= innerHeight && el.contains(mid)
        })
      )
      .toBe(true)
  await inView()
  await expect(diagram).toBeInViewport({ ratio: 0.99 })
  await expect(diagram).toHaveAttribute('data-layout', 'sankey')
  await fits()
  await expect(table.locator('thead th').nth(2)).toBeHidden()
  await expect(
    table.locator('tr[data-row="baselineSpending"] .ws-flowtable-share-inline')
  ).toBeVisible()
  await page.setViewportSize({ width: 834, height: 1194 })
  await expect.poll(pair).toBe(false)
  await fits()
  await inView()
  await expect(year).toHaveValue('68')
  await expect(open).toHaveAttribute('aria-expanded', 'true')
  await page.setViewportSize({ width: 1194, height: 834 })
  await expect.poll(pair).toBe(true)
  await expect(open).toHaveAttribute('aria-expanded', 'true')
  await inView()
  await expect(year).toHaveValue('68')
  await toggle.tap()
  await expect.poll(pair).toBe(false)
  await inView()
  await toggle.tap()
  await expect.poll(pair).toBe(true)
  await inView()
  await expectNoHorizontalOverflow(page)
})

test('opening a group on a phone keeps its heading on screen as the diagram grows above it', async ({
  page,
}) => {
  const { id, table } = await ledger(page, 'de', 390, 844)
  const heading = id('cashflow-toggle-baselineSpending')
  const item = table.locator('tr[data-row="baselineSpending:food"]')
  await heading.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await heading.tap()
  await expect(item).toBeVisible()
  await expect(heading).toBeInViewport({ ratio: 1 })
  await expect(item).toBeInViewport({ ratio: 0.98 })
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(heading).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(heading).toBeInViewport({ ratio: 1 })
  await heading.tap()
  await expect(item).toHaveCount(0)
  await expect(heading).toBeInViewport({ ratio: 1 })
})
