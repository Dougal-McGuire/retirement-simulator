import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  openSection,
  waitForScrollSettled,
} from './helpers/workspace'

test.use({ hasTouch: true })

function shortcuts(page: Page) {
  const dock = page.getByTestId('result-dock')
  return {
    dock,
    draw: dock.getByTestId('dock-first-draw'),
    head: page.locator('[data-fact=draw] button'),
    mini: dock.getByTestId('dock-chart'),
    age: dock.locator('.ws-dock-lasts'),
    chart: page.getByTestId('fan-chart'),
    euro: page.getByTestId('display-toggle'),
    corridor: page.getByTestId('spending-corridor-chart'),
  }
}

async function usable(button: Locator) {
  await expect(button).toBeInViewport({ ratio: 1 })
  const dimensions = await button.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = [r.left + 2, r.right - 2].every((x) =>
      [r.top + 2, r.bottom - 2].every((y) => el.contains(document.elementFromPoint(x, y)))
    )
    return {
      hit,
      fit: el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
      target: Math.min(r.width, r.height) >= 44,
    }
  })
  expect(dimensions).toEqual({ hit: true, fit: true, target: true })
}

test('the first screen gives the monthly gross figure beside the balance, with one large asset plot', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/en/simulation')
  const { draw, head, mini, age, chart, euro, corridor } = shortcuts(page)
  const before = await readPersistedState(page)
  await expect(chart).toBeInViewport()
  await expect(draw).toBeVisible()
  await expect(mini).not.toBeVisible()
  await usable(draw)
  await usable(age)
  await expect(draw).toContainText('€6,229/mo')
  await expect(draw).toHaveAccessibleName(/gross.*60|60.*gross/i)
  await expect(head).toContainText('€6,229/mo')
  await euro.getByRole('radio').last().tap()
  await expect(draw).toContainText('€5,502/mo')
  await expect(draw).toHaveAccessibleName(/today/i)
  await chart.getByRole('combobox').selectOption('78')
  await draw.tap()
  await expect(corridor.getByRole('combobox')).toHaveValue('follow', { timeout: 15000 })
  await expect(corridor.getByTestId('corridor-plot')).toHaveAttribute('aria-valuenow', '60')
  await expect(corridor.getByTestId('corridor-sale-gross')).toContainText('€5,502')
  await expect(page.getByTestId('section-link-withdrawal')).toHaveAttribute(
    'aria-current',
    'location'
  )
  await expect(mini).toBeVisible()
  await expect(draw).not.toBeVisible()
  await mini.tap()
  await waitForScrollSettled(page)
  await expect(draw).toBeVisible()
  await expect(chart).toBeInViewport()
  expect(await readPersistedState(page)).toEqual(before)
})

test('after a phone edit, the monthly value, changes and coverage all have separate touch targets', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const { draw, age, mini, head } = shortcuts(page)
  await expect(draw).toBeVisible()
  await expect(draw).toContainText('6.229')
  await page.getByTestId('mode-edit').tap()
  await expect(mini).toBeVisible()
  await page.getByTestId('editor-retirementAge-increase').tap()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  await openSection(page, 'result')
  await expect(draw).toBeVisible()
  await expect(draw).toHaveAccessibleName(/61/)
  await expect(draw).toContainText(await head.innerText())
  await usable(draw)
  await usable(age)
  await usable(page.getByTestId('change-menu-trigger'))
  await expectNoHorizontalOverflow(page)
  await draw.press('Enter')
  await expect(page.getByTestId('spending-corridor-chart').getByRole('combobox')).toHaveValue(
    'follow'
  )
  await expect(page.getByTestId('corridor-plot')).toHaveAttribute('aria-valuenow', '61')
  expect((await readPersistedState(page))?.draft?.retirementAge).toBe(61)
})

test('landscape and tablet retain the miniature and other sections keep the route back to Results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  const { mini, draw } = shortcuts(page)
  await expect(mini).toBeInViewport()
  await expect(draw).not.toBeVisible()
  await page.setViewportSize({ width: 761, height: 822 })
  await expect(mini).toBeInViewport()
  await expect(draw).not.toBeVisible()
  await page.setViewportSize({ width: 760, height: 822 })
  await expect(draw).toBeVisible()
  await usable(draw)
  for (const section of ['cashflow', 'withdrawal', 'levers'] as const) {
    await openSection(page, section)
    await expect(mini).toBeVisible()
    await expect(draw).not.toBeVisible()
    await mini.tap()
    await waitForScrollSettled(page)
    await expect(draw).toBeVisible()
    await expect(page.getByTestId('section-link-result')).toHaveAttribute(
      'aria-current',
      'location'
    )
  }
})

test('a five-digit monthly draw fits the smallest German result row without abbreviation', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal')
  await page.getByTestId('withdrawal-strategy-percentOfPortfolio').click()
  const savings = page.getByTestId('edit-savings')
  if ((await savings.getAttribute('aria-expanded')) !== 'true') await savings.click()
  const assets = page.locator('#editor-currentAssets')
  await assets.fill('5000000')
  await assets.blur()
  await expect
    .poll(async () => (await readPersistedState(page))?.working?.currentAssets)
    .toBe(5_000_000)
  await page.setViewportSize({ width: 320, height: 740 })
  await openSection(page, 'result')
  const { draw, head, age } = shortcuts(page)
  await expect(draw).toHaveText(/\d{2}\.\d{3}\s*€\/Mon\./)
  await expect(draw).toContainText(await head.innerText())
  await page.evaluate(() => document.fonts.ready)
  await usable(draw)
  await usable(age)
  await expectNoHorizontalOverflow(page)

  // A larger balance adds a digit to the neighbouring column. The
  // shortcut uses a shorter amount and still speaks the full one.
  await page.setViewportSize({ width: 1194, height: 834 })
  await expect(savings).toBeVisible()
  if ((await savings.getAttribute('aria-expanded')) !== 'true') await savings.click()
  await assets.fill('50000000')
  await assets.blur()
  await expect(head).toHaveText(/251\.036/)
  await page.setViewportSize({ width: 320, height: 740 })
  await openSection(page, 'result')
  await expect(draw).toContainText(/251\s*T€\/Mon/)
  await expect(draw).toHaveAccessibleName(/251\.036/)
  await usable(draw)
  const end = page.getByTestId('result-dock').locator('.ws-dock-end')
  await expect(end).toContainText('106,16')
  expect(await end.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
