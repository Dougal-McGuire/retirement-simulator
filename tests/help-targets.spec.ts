import type { Locator, Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
import { setup } from './helpers/setup'

const tipSelector = '[data-slot=info-tip]'
const callout = '[data-slot=info-tip-content]'

async function openMarket(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, '/de/simulation#assumptions:market')
  const anchor = page.locator('#plan-editor-market ' + tipSelector).first()
  await anchor.scrollIntoViewIfNeeded()
  return { anchor, tip: page.locator(callout) }
}

async function offsetTap(page: Page, anchor: Locator) {
  // Centred, not merely "in view": the setup's fixed footer covers the
  // bottom of a small phone, and a tap there would leave the setup.
  await anchor.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const at = await anchor.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2 + 17, y: r.top + r.height / 2 - 16 }
  })
  await page.touchscreen.tap(at.x, at.y)
  await expect(anchor).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator(callout)).toBeInViewport({ ratio: 1 })
}

test.describe('reading help by touch', () => {
  test.use({ hasTouch: true })

  test('the corner beside a small help icon opens its explanation and leaves the minus control available', async ({
    page,
  }) => {
    const { steps } = await setup(page, 'de', 320, 740)
    const before = await readPersistedState(page)
    const age = page.locator('.setup-ages ' + tipSelector).nth(1)
    await offsetTap(page, age)
    await page.keyboard.press('Escape')
    await expect(page.locator(callout)).toHaveCount(0)
    await steps.last().tap()
    const inflation = page
      .locator('.ws-slider-heading')
      .filter({ has: page.locator('#averageInflation-input') })
    await offsetTap(page, inflation.locator(tipSelector))
    await page.keyboard.press('Escape')
    expect(await readPersistedState(page)).toEqual(before)
    const decrease = page.getByTestId('averageInflation-decrease')
    await decrease.tap({ position: { x: 3, y: 3 } })
    await expect(page.locator('#averageInflation-input')).toHaveValue('2,4')
    await expect(page.locator(callout)).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
  })

  test('an open explanation follows its control and closes before it can cover the toolbar', async ({
    page,
  }) => {
    const { anchor, tip } = await openMarket(page, 568, 320)
    await anchor.tap()
    await expect(tip).toBeInViewport({ ratio: 1 })
    const pane = page.locator('.ws-panel-body:visible')
    await pane.evaluate((el) => el.scrollBy({ top: 6, behavior: 'instant' }))
    await expect(tip).toBeVisible()
    // The field has moved above its own scroll area but is still inside
    // the window. An explanation left at that position hides the toolbar.
    await anchor.evaluate((el) => {
      const pane = el.closest('.ws-panel-body')!
      pane.scrollBy({
        top: el.getBoundingClientRect().bottom - pane.getBoundingClientRect().top + 8,
        behavior: 'instant',
      })
    })
    await expect(anchor).not.toBeInViewport()
    await expect(tip).toHaveCount(0)
    await expect(anchor).toHaveAttribute('aria-expanded', 'false')
    await expectNoHorizontalOverflow(page)
  })
})

test('hover help stays open while the pointer moves onto the explanation, then Escape closes it', async ({
  page,
}) => {
  const { anchor, tip } = await openMarket(page, 1366, 890)
  await anchor.hover()
  await expect(tip).toBeVisible()
  const box = await tip.boundingBox()
  if (!box) throw new Error('The market explanation is missing')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect(tip).toBeVisible()
  await expect.poll(() => tip.evaluate((el) => el.matches(':hover'))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
})

test.describe('help beside a desktop input', () => {
  test.use({ hasTouch: true })
  test('the outer edge opens help and the first pixel inside the return field still edits it', async ({
    page,
  }) => {
    const { anchor, tip } = await openMarket(page, 1194, 834)
    const input = page
      .locator('#plan-editor-market .ws-slider-heading')
      .filter({ has: page.locator(tipSelector) })
      .first()
      .locator('input')
      .first()
    await anchor.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const rect = await anchor.boundingBox()
    if (!rect) throw Error('Missing return help')
    await page.touchscreen.tap(rect.x + rect.width / 2 + 21, rect.y + rect.height / 2)
    await expect(tip).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)
    await input.tap({ position: { x: 1, y: 18 } })
    await expect(input).toBeFocused()
    await expect(tip).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
  })
})
