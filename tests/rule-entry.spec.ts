import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  waitForResults,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

type Param = 'dsWithdrawalRate' | 'dsCeilingRate' | 'dsFloorRate'

function control(page: Page, key: Param) {
  const id = 'planner-' + key
  return {
    entry: page.locator('#' + id + '-input'),
    track: page.locator('#' + id).getByRole('slider'),
    marker: page.getByTestId(id + '-saved'),
    restore: page.getByTestId(id + '-restore'),
    warning: page.locator('#' + id + '-error'),
    revert: page.getByTestId(id + '-revert'),
    sign: page.getByTestId(id + '-input-sign'),
  }
}
const working = async (page: Page, key: Param) => (await readPersistedState(page))?.working?.[key]
const stored = async (page: Page, key: Param) => (await readPersistedState(page))?.storedPlan?.[key]

test('German withdrawal and guardrail percentages keep hundredths on the slider, in the explanation and after reload', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal:rule')
  const rule = page.getByTestId('plan-editor-withdrawal')
  // The deep link opens the group after hydration. A second click while
  // the link takes effect can close it again on a slower device.
  await expect(page.getByTestId('edit-rule')).toHaveAttribute('aria-expanded', 'true')
  await expect(rule).toBeVisible()
  const changes = [
    ['dsWithdrawalRate', '4,37', '4,37', 'Entnahmerate', 4.37],
    ['dsCeilingRate', '5.65', '5,65', 'Max. Anstieg pro Jahr', 5.65],
    ['dsFloorRate', '−3,17 %', '-3,17', 'Max. Rückgang pro Jahr', -3.17],
  ] as const
  for (const [key, typed, display, label, rate] of changes) {
    const c = control(page, key)
    await expect(c.entry).toHaveAccessibleName(label)
    await expect(c.entry).toHaveAttribute('inputmode', 'decimal')
    await expect(c.track).toHaveAccessibleName(label)
    await c.entry.fill(typed)
    await c.entry.press('Enter')
    await expect(c.entry).toHaveValue(display)
    await expect(c.track).toHaveAttribute('aria-valuenow', String(rate))
    await expect(c.restore).toBeVisible()
    await expect(c.marker).toBeAttached()
    await expect.poll(() => working(page, key)).toBeCloseTo(rate / 100, 9)
    expect(await stored(page, key)).not.toBeCloseTo(rate / 100, 9)
    await expectNoHorizontalOverflow(page)
  }
  await expect(page.getByTestId('assumption-card-rule')).toContainText('4,37')
  const help = rule.locator('.ws-withdrawal-effect')
  await expect(help).toContainText('5,65')
  await expect(help).toContainText('3,17')
  await expect(help).not.toContainText('-3,17')
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await expect(page).toHaveURL(/#withdrawal:rule$/)
  await page.reload()
  await waitForResults(page)
  await expect(rule).toBeVisible()
  for (const [key, , display, , rate] of changes) {
    const c = control(page, key)
    await expect(c.entry).toHaveValue(display)
    await expect(c.restore).toHaveCount(0)
    await expect.poll(() => stored(page, key)).toBeCloseTo(rate / 100, 9)
  }
})

test('restoring one guardrail preserves the other changes and returns focus to the matching slider', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'rule')
  const rate = control(page, 'dsWithdrawalRate')
  const top = control(page, 'dsCeilingRate')
  const cut = control(page, 'dsFloorRate')
  await top.entry.fill('6.13')
  await top.entry.press('Enter')
  await cut.entry.fill('-4.57')
  await cut.entry.press('Enter')
  await rate.track.press('ArrowRight')
  await expect(rate.entry).toHaveValue('4.25')
  await expect(cut.restore).toContainText('2.5')
  await expect(cut.track).toHaveAccessibleDescription(/2\.5/)
  await cut.restore.click()
  await expect(cut.track).toBeFocused()
  await expect(cut.entry).toHaveValue('-2.5')
  await expect(cut.restore).toHaveCount(0)
  await expect(top.entry).toHaveValue('6.13')
  await expect(rate.entry).toHaveValue('4.25')
  await expect(top.marker).toBeAttached()
  await top.entry.fill('7.65')
  await top.entry.press('Escape')
  await expect(top.entry).toHaveValue('6.13')
  await top.restore.click()
  await expect(top.track).toBeFocused()
  await expect(top.entry).toHaveValue('5')
  await expect.poll(() => working(page, 'dsWithdrawalRate')).toBeCloseTo(0.0425, 8)
  await expectNoHorizontalOverflow(page)
})

test('a folded invalid withdrawal rate blocks Save without persisting its valid prefix', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'rule')
  const rate = control(page, 'dsWithdrawalRate')
  const top = control(page, 'dsCeilingRate')
  await top.entry.fill('7.11')
  await top.entry.press('Enter')
  await rate.entry.fill('')
  await rate.entry.pressSequentially('5,176')
  await rate.entry.press('Enter')
  await expect(rate.warning).toBeVisible()
  await expect(rate.entry).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => working(page, 'dsWithdrawalRate')).toBeCloseTo(0.04, 8)
  await page.getByTestId('edit-rule').click()
  await expect(rate.entry).toBeHidden()
  await page.getByTestId('command-save').click()
  await expect(rate.entry).toBeFocused()
  await expect(rate.entry).toHaveValue('5,176')
  await expect(rate.warning).toBeInViewport({ ratio: 0.99 })
  expect(await stored(page, 'dsCeilingRate')).toBeCloseTo(0.05, 8)
  await rate.revert.click()
  await expect(rate.entry).toHaveValue('4')
  await expect(rate.entry).toBeFocused()
  await expect(rate.warning).toBeHidden()
  await page.getByTestId('command-save').click()
  await expect.poll(() => stored(page, 'dsCeilingRate')).toBeCloseTo(0.0711, 8)
  await expectNoHorizontalOverflow(page)
})

test('on a phone the spending floor accepts a touch-entered negative number and refuses an increase', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'rule')
  const cut = control(page, 'dsFloorRate')
  await cut.entry.fill('3,75')
  await cut.entry.press('Enter')
  await expect(cut.entry).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => working(page, 'dsFloorRate')).toBeCloseTo(-0.025, 8)
  await expect(cut.sign).toHaveAccessibleName(/Vorzeichen.*Rückgang/i)
  if (test.info().project.use.hasTouch) await cut.sign.tap()
  else await cut.sign.click()
  await expect(cut.entry).toBeFocused()
  await expect(cut.entry).toHaveValue('-3,75')
  await expect(cut.warning).toBeHidden()
  await cut.entry.press('Enter')
  await expect(cut.track).toHaveAttribute('aria-valuenow', '-3.75')
  await expect.poll(() => working(page, 'dsFloorRate')).toBeCloseTo(-0.0375, 8)
  await expect(control(page, 'dsWithdrawalRate').sign).toHaveCount(0)
  await expect(control(page, 'dsCeilingRate').sign).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('changing rules clears irrelevant corrections and keeps valid settings and their undo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'rule')
  const rate = control(page, 'dsWithdrawalRate')
  const top = control(page, 'dsCeilingRate')
  const cut = control(page, 'dsFloorRate')
  await rate.entry.fill('5.13')
  await rate.entry.press('Enter')
  await top.entry.fill('16')
  await top.entry.press('Enter')
  await expect(top.warning).toBeVisible()
  await page.getByTestId('withdrawal-strategy-percentOfPortfolio').click()
  await expect(top.entry).toHaveCount(0)
  await expect(cut.entry).toHaveCount(0)
  await expect(rate.entry).toHaveValue('5.13')
  await expect(page.locator('#planner-spendingFloorReal')).toBeVisible()
  await page.getByTestId('withdrawal-strategy-vanguardDynamic').click()
  await expect(top.entry).toHaveValue('5')
  await expect(top.warning).toHaveCount(0)
  await expect(rate.restore).toBeVisible()
  await rate.restore.click()
  await expect(rate.entry).toHaveValue('4')
  await expect(rate.track).toBeFocused()
  await page.getByTestId('withdrawal-strategy-fixedReal').click()
  await expect(rate.entry).toHaveCount(0)
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('the guardrail example separates last year’s spending from annual cuts and raises in today’s euros', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page)
  await openPanel(page, 'rule')
  const example = page.getByTestId('guardrail-example')
  const top = control(page, 'dsCeilingRate')
  const cut = control(page, 'dsFloorRate')
  await expect(example).toContainText(/1,000/)
  await expect(example).toContainText(/975/)
  await expect(example).toContainText(/1,050/)
  await expect(top.entry).toHaveAccessibleName('Max. yearly increase')
  await expect(cut.entry).toHaveAccessibleName('Max. yearly cut')
  await cut.entry.fill('-2.17')
  await cut.entry.press('Enter')
  await expect(example).toContainText('978.30')
  await top.entry.fill('10.13')
  await top.entry.press('Enter')
  await expect(example).toContainText('1,101.30')
  await cut.restore.click()
  await expect(example).toContainText('975')
  await expect(example).toContainText('1,101.30')
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('withdrawal-strategy-percentOfPortfolio').click()
  await expect(example).toHaveCount(0)
  await expect(page.locator('#planner-spendingFloorReal')).toBeVisible()
})

test('opening a rule near the bottom brings all five choices into view without moving the results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const header = page.getByTestId('edit-rule')
  const body = page.getByTestId('edit-panel').locator('.ws-panel-body')
  await header.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  const y = await page.evaluate(() => window.scrollY)
  const before = await header.boundingBox()
  const viewport = await body.boundingBox()
  expect(before!.y).toBeGreaterThan(viewport!.y + viewport!.height / 2)
  await header.click()
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('withdrawal-strategy-fixedReal')).toBeInViewport({ ratio: 0.99 })
  await expect(page.getByTestId('withdrawal-strategy-lifecycleDynamic')).toBeInViewport({
    ratio: 0.99,
  })
  expect((await header.boundingBox())!.y).toBeGreaterThanOrEqual(viewport!.y - 1)
  expect(await page.evaluate(() => window.scrollY)).toBe(y)
  await expectNoHorizontalOverflow(page)
})

test('the annual floor shows a monthly equivalent and stays distinct from the budget check', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page)
  await openPanel(page, 'rule')
  await page.getByTestId('withdrawal-strategy-percentOfPortfolio').click()
  const yearly = page.locator('#planner-spendingFloorReal')
  const check = page.locator('#planner-lifestyleFloorMonthlyReal')
  const monthly = page.locator('#planner-spendingFloorReal-note')
  await expect(monthly).toContainText('No spending floor')
  await expect(page.locator('#planner-lifestyleFloorMonthlyReal-note')).toContainText(
    /withdrawals stay the same/i
  )
  await yearly.fill('36001')
  await yearly.press('Enter')
  await expect(monthly).toContainText('3,000.08')
  await expect(yearly).toHaveAccessibleDescription(/3,000.08/)
  await expect(check).toHaveValue('0')
  await check.fill('4100.75')
  await check.press('Enter')
  await expect(monthly).toContainText('3,000.08')
  await yearly.fill('500001')
  await yearly.press('Enter')
  await expect(yearly).toHaveAttribute('aria-invalid', 'true')
  await expect(monthly).toBeHidden()
  await yearly.press('Escape')
  await expect(monthly).toContainText('3,000.08')
  await page.getByTestId('withdrawal-strategy-lifecycleDynamic').click()
  await expect(monthly).toContainText('3,000.08')
  await expectNoHorizontalOverflow(page)
})

test('an explicit group link leaves the caret with someone who has already started editing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation#withdrawal:rule')
  const header = page.getByTestId('edit-rule')
  const entry = control(page, 'dsCeilingRate').entry
  await expect(header).toBeFocused()
  await expect(entry).toBeVisible()
  await header.click()
  await expect(header).toHaveAttribute('aria-expanded', 'false')

  // Enter the field on the first frame where it can be edited. The link's
  // deferred scroll and focus run two frames after the group opens.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const input = document.querySelector<HTMLInputElement>('#planner-dsCeilingRate-input')
      if (
        !input?.offsetWidth ||
        document.querySelector('[data-testid=edit-rule]')?.getAttribute('aria-expanded') !== 'true'
      )
        return
      observer.disconnect()
      input.focus()
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            document.body.dataset.linkPainted = 'true'
          })
        )
      )
    })
    observer.observe(document.body, { attributes: true, childList: true, subtree: true })
    location.hash = '#withdrawal:rule'
  })
  await expect(page.locator('body')).toHaveAttribute('data-link-painted', 'true')
  await expect(entry).toBeFocused()
  await entry.fill('5,65')
  await page.keyboard.press('Enter')
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(() => working(page, 'dsCeilingRate')).toBeCloseTo(0.0565, 9)
})
