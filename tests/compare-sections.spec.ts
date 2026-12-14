import type { Locator, Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  readPersistedState,
  test,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function comparison(page: Page) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await page.getByTestId('editor-retirementAge-increase').click()
  const before = await readPersistedState(page)
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  const trigger = view.getByTestId('compare-jump')
  await expect(trigger).toBeVisible()
  const menu = view.getByTestId('compare-jump-menu')
  const heading = (name: string) => view.locator('#compare-' + name + '-title')
  const chart = view.getByTestId('compare-fan-chart')
  const age = chart.locator('.ws-year-picker select')
  await age.selectOption('78')
  return { view, menu, trigger, before, heading, age }
}

const check = async (node: Locator) => {
  await expect
    .poll(() =>
      node.evaluate((el) => {
        const r = el.getBoundingClientRect()
        if (r.top < 0 || r.bottom > innerHeight + 1 || r.width < 1 || r.height < 1) return false
        return [0.15, 0.5, 0.85].every((t) =>
          el.contains(document.elementFromPoint(r.left + r.width * 0.5, r.top + r.height * t))
        )
      })
    )
    .toBe(true)
}

test('jump around the comparison on a phone without changing age or history', async ({ page }) => {
  test.slow()
  const { trigger, menu, heading, age, before } = await comparison(page)
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 740],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(trigger).toHaveAccessibleName(
      width === 320 ? 'Compare · Jump to section' : 'Compare plans · Jump to section'
    )
    await page.evaluate(() =>
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
    )
    for (const [name, target] of [
      ['Assets', 'assets'],
      ['Spending', 'spending'],
      ['Assumptions', 'inputs'],
    ]) {
      await check(trigger)
      await trigger.tap()
      const item = menu.getByRole('menuitem', { name })
      await check(item)
      await item.tap()
      await expect(menu).toHaveCount(0)
      await expect(heading(target)).toBeFocused()
      await check(heading(target))
      await expect(age).toHaveValue('78')
      await expect(page).toHaveURL(/#compare$/)
    }
    await trigger.tap()
    await menu.getByRole('menuitem', { name: 'Plans and outcomes' }).tap()
    await expect(page.locator('#compare-title')).toBeFocused()
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
    // At the top the result strip is still visible above the pinned row.
    await trigger.tap()
    const items = menu.getByRole('menuitem')
    await expect(items).toHaveCount(4)
    for (const item of await items.all()) await check(item)
    await menu.getByRole('menuitem', { name: 'Assets' }).tap()
    await check(heading('assets'))
    await expect(age).toHaveValue('78')
    if (width === 320) {
      // The selected period and the unit share the toolbar with this
      // heading. A jump still needs a visible focus destination.
      const fan = page.getByTestId('compare-fan-chart')
      await fan.getByTestId('fan-options-trigger').tap()
      await fan
        .getByTestId('fan-options')
        .getByRole('button', { name: 'Retired', exact: true })
        .tap()
      await page.keyboard.press('Escape')
      await trigger.tap()
      await menu.getByRole('menuitem', { name: 'Assets' }).tap()
      await expect(heading('assets')).toBeFocused()
      await check(heading('assets'))
      await check(fan.getByTestId('fan-range-reset'))
      await check(fan.getByTestId('fan-unit'))
      await fan.getByTestId('fan-range-reset').tap()
      await expect(age).toHaveValue('78')
    }
    await expectNoHorizontalOverflow(page)
  }
  expect(await readPersistedState(page)).toEqual(before)
  await page.goBack()
  await expect(page.getByTestId('compare-view')).toHaveCount(0)
})

test('the comparison menu supports Escape and skips sections without results', async ({ page }) => {
  const { view, trigger, menu, heading } = await comparison(page)
  await trigger.press('ArrowDown')
  await expect(menu.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('End')
  await expect(menu.getByRole('menuitem', { name: 'Assumptions' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(heading('assets')).toBeFocused()
  await check(heading('assets'))
  await view.locator('.compare-chip[aria-pressed=true]').last().click()
  await expect(view.getByTestId('compare-spending')).toHaveCount(0)
  await trigger.press('ArrowDown')
  await expect(menu.getByRole('menuitem')).toHaveCount(3)
  await expect(menu.getByRole('menuitem', { name: 'Spending' })).toHaveCount(0)
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(heading('inputs')).toBeFocused()
  await check(heading('inputs'))
})
