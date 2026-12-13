import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  nudgeLever,
  openPanel,
  leverSlider,
  readPersistedState,
  showCanvas,
  showColumn,
  expectNoHorizontalOverflow,
  expectViewportPanelMode,
  waitForScrollSettled,
} from './helpers/workspace'

function control(page: Page, field: string) {
  const root = page.locator('#editor-' + field)
  const thumb = root.getByRole('slider')
  const restore = page.getByTestId('editor-' + field + '-restore')
  const tick = page.getByTestId('editor-' + field + '-saved')
  const x = async (target: typeof tick) =>
    target.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return rect.x + rect.width / 2
    })
  return { root, thumb, restore, tick, x }
}

test('retirement age marks the saved position as the thumb moves and one key restores only that change', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const { root, thumb, restore, tick, x } = control(page, 'retirementAge')
  await expect(thumb).toHaveAttribute('aria-valuenow', '60')
  await expect(restore).toHaveCount(0)
  await expect(tick).toHaveCount(0)
  await expect(thumb).toHaveAccessibleDescription(/Geplanter Zeitpunkt/)
  const savedX = await x(thumb)
  const bounds = () => root.evaluate((el) => el.getBoundingClientRect().top)
  const y = await bounds()
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(restore).toBeVisible()
  await expect(restore).toHaveAccessibleName(/^Gespeichert 60/)
  await expect(restore).toHaveText(/60/)
  await expect(thumb).toHaveAccessibleDescription(/Geplanter Zeitpunkt.*Gespeichert.*60/i)
  await expect(tick).toBeVisible()
  expect(await bounds()).toBeCloseTo(y, 0)
  expect(Math.abs((await x(tick)) - savedX)).toBeLessThan(1.5)
  await thumb.press('ArrowRight')
  await expect(thumb).toHaveAttribute('aria-valuenow', '62')
  expect(Math.abs((await x(tick)) - savedX)).toBeLessThan(1.5)
  await expect(thumb).toBeFocused()
  await restore.press('Enter')
  await expect(thumb).toHaveAttribute('aria-valuenow', '60')
  await expect(thumb).toBeFocused()
  await expect(restore).toHaveCount(0)
  await expect(tick).toHaveCount(0)
  await expect(page.getByTestId('result-bar')).not.toHaveAttribute('data-dirty', 'true')
  expect((await readPersistedState(page))?.draft).toBeNull()
  await page.keyboard.press('Control+z')
  await expect(thumb).toHaveAttribute('aria-valuenow', '62')
  await expect(restore).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('resetting a percentage keeps other edits and a saved draft becomes the new reference', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await nudgeLever(page)
  await openPanel(page, 'market')
  const roi = control(page, 'averageROI')
  const risk = control(page, 'roiVolatility')
  await expect(roi.thumb).toHaveAttribute('aria-valuenow', '7')
  await roi.thumb.press('ArrowRight')
  await risk.thumb.press('ArrowLeft')
  await expect(roi.restore).toBeVisible()
  await expect(risk.restore).toBeVisible()
  await expect(roi.thumb).toHaveAccessibleDescription(/Saved.*7/i)
  const prior = await readPersistedState(page)
  expect(prior?.working?.averageROI).toBeCloseTo(0.0725, 6)
  await roi.restore.click()
  await expect(roi.restore).toHaveCount(0)
  await expect(risk.restore).toBeVisible()
  await expect(leverSlider(page)).toHaveAttribute('aria-valuenow', '61')
  expect((await readPersistedState(page))?.working).toEqual({ ...prior!.working, averageROI: 0.07 })
  await page.getByTestId('review-restored-toast-undo').click()
  await expect(roi.thumb).toHaveAttribute('aria-valuenow', '7.25')
  await page.getByTestId('command-save').click()
  await expect(roi.restore).toHaveCount(0)
  await expect(risk.restore).toHaveCount(0)
  await roi.thumb.press('ArrowRight')
  await expect(roi.restore).toContainText('7.25')
  await roi.restore.press('Space')
  await expect(roi.thumb).toHaveAttribute('aria-valuenow', '7.25')
  await expect(roi.thumb).toBeFocused()
  expect((await readPersistedState(page))?.draft).toBeNull()
  await expectNoHorizontalOverflow(page)
})

test('a market preset shows separate saved values with 44px restore buttons even on the smallest phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'market')
  const roi = control(page, 'averageROI')
  const risk = control(page, 'roiVolatility')
  const x = await roi.x(roi.thumb)
  await page.getByRole('button', { name: /Hohes Wachstum/ }).click()
  await expect(roi.thumb).toHaveAttribute('aria-valuenow', '9.5')
  await expect(risk.thumb).toHaveAttribute('aria-valuenow', '20')
  for (const field of [roi, risk]) {
    await expect(field.tick).toBeVisible()
    await expect(field.restore).toHaveAccessibleName(/%/)
    const box = (await field.restore.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
    const row = field.restore.locator('..')
    expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(box.y).toBeGreaterThanOrEqual(
      (await field.root.evaluate((el) => el.getBoundingClientRect().bottom)) - 0.5
    )
  }
  expect(Math.abs((await roi.x(roi.tick)) - x)).toBeLessThan(1.5)
  await roi.restore.click()
  await expect(risk.restore).toBeVisible()
  await expect(risk.thumb).toHaveAttribute('aria-valuenow', '20')
  await expect(roi.thumb).toHaveAttribute('aria-valuenow', '7')
  await expect(roi.restore).toHaveCount(0)
  await risk.restore.click()
  await expect(risk.restore).toHaveCount(0)
  await expect(page.getByTestId('result-bar')).not.toHaveAttribute('data-dirty', 'true')
  await expectNoHorizontalOverflow(page)
})

test('when the saved retirement age is no longer available, restoration reviews dependent dates', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const retirement = await nudgeLever(page)
  const { restore, tick } = control(page, 'retirementAge')
  await expect(tick).toBeVisible()
  const today = page.locator('#editor-currentAge')
  await today.fill('60')
  await today.blur()
  await expect(retirement).toHaveAttribute('aria-valuemin', '61')
  await expect(tick).toHaveCount(0)
  await restore.click()
  const dialog = page.getByTestId('draft-review')
  await expect(
    dialog.locator('[data-review="field:retirementAge"]').getByRole('checkbox')
  ).toBeChecked()
  await expect(dialog.getByRole('alert')).toContainText('later than your current age')
  await expect(dialog.getByTestId('review-restore')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(restore).toBeFocused()
  await expect(retirement).toHaveAttribute('aria-valuenow', '61')
  await expect(today).toHaveValue('60')
})

test('a slider restoration keeps an unfinished budget item and checks before applying it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  const retirement = await nudgeLever(page)
  await openPanel(page, 'flows')
  await page
    .getByTestId('cashflow-row-food')
    .getByRole('button', { name: /^Edit:/ })
    .click()
  const name = page.locator('#cashflow-name-food')
  await name.fill('Weekend groceries')
  const { restore } = control(page, 'retirementAge')
  await expect(restore).toBeVisible()
  await restore.click()
  const guard = page.getByRole('dialog', { name: 'Apply this item?' })
  await guard.getByRole('button', { name: 'Keep editing' }).click()
  await expect(name).toHaveValue('Weekend groceries')
  await expect(retirement).toHaveAttribute('aria-valuenow', '61')
  await restore.click()
  await guard.getByRole('button', { name: 'Save', exact: true }).click()
  const dialog = page.getByTestId('draft-review')
  await expect(
    dialog.locator('[data-review="field:retirementAge"]').getByRole('checkbox')
  ).toBeChecked()
  await expect(
    dialog.locator('[data-review="flow:food:terms"]').getByRole('checkbox')
  ).not.toBeChecked()
  await dialog.getByTestId('review-restore').click()
  await expect(retirement).toHaveAttribute('aria-valuenow', '60')
  await expect(page.getByTestId('cashflow-row-food')).toContainText('Weekend groceries')
})

test('two market sliders stay level as their values change length or equity labels take a second line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'market')
  const roi = control(page, 'averageROI')
  const risk = control(page, 'roiVolatility')
  const y = async () =>
    roi.root.evaluate(
      (el) => el.getBoundingClientRect().top + el.closest('#edit-panel-body')!.scrollTop
    )
  const checkPair = async () => {
    // Opening the market panel scrolls the column. Measure both tracks in
    // the same frame so the scroll distance cannot affect their alignment.
    const pair = roi.root.or(risk.root)
    await expect(pair).toHaveCount(2)
    const [first, second] = await pair.evaluateAll((tracks) =>
      tracks.map((track) => {
        const { left, right, top, width } = track.getBoundingClientRect()
        return { id: track.id, left, right, top, width }
      })
    )
    expect(first.id).toBe('editor-averageROI')
    expect(first.width).toBeGreaterThan(0)
    expect(second.width).toBeGreaterThan(0)
    expect(first.right).toBeLessThan(second.left)
    expect(first.top).toBeCloseTo(second.top, 0)
  }
  await checkPair()
  await roi.thumb.press('End')
  await risk.thumb.press('End')
  await checkPair()
  const top = await y()
  await roi.thumb.press('ArrowLeft')
  await expect(roi.thumb).toHaveAttribute('aria-valuenow', '11.75')
  await checkPair()
  expect(await y()).toBeCloseTo(top, 0)
  await page.locator('#editor-glidePathEnabled').click()
  await checkPair()
  await page.getByTestId('market-model-historical').click()
  await expect(roi.restore).toHaveCount(0)
  await expect(risk.tick).toHaveCount(0)
  await checkPair()
  await page.getByTestId('market-model-monteCarlo').click()
  await expect(roi.restore).toBeVisible()
  await checkPair()
  await expectNoHorizontalOverflow(page)
})

test('phone landscape keeps the year controls together and Undo leaves the next market choice free', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  const age = control(page, 'retirementAge')
  await age.thumb.press('ArrowRight')
  const panel = page.locator('#edit-panel-body')
  await expect(page.getByTestId('command-save')).toBeInViewport()
  const header = page.getByTestId('editor-retirementAge-increase')
  const actions = [age.thumb, header, age.restore]
  const fits = async () => {
    const bounds = (await panel.boundingBox())!
    for (const action of actions) {
      const r = (await action.boundingBox())!
      if (r.y < bounds.y - 0.1 || r.y + r.height > bounds.y + bounds.height + 0.1) return false
    }
    return true
  }
  await expect.poll(fits).toBe(true)
  await age.restore.press('Enter')
  await expect(age.thumb).toBeFocused()
  await expect(age.thumb).toBeInViewport({ ratio: 1 })
  const undo = page.getByTestId('review-restored-toast-undo')
  await expect(undo).toBeInViewport({ ratio: 1 })
  const notice = await page.locator('.input-undo-notice .ui-input-notice').boundingBox()
  expect(notice!.y + notice!.height).toBeLessThanOrEqual((await panel.boundingBox())!.y + 1)
  await expect(page.getByTestId('group-jump')).toBeInViewport({ ratio: 1 })
  await age.thumb.press('ArrowLeft')
  await openPanel(page, 'market')
  const model = page.getByTestId('market-model-historical')
  await model.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect
    .poll(() =>
      model.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
    )
    .toBe(true)
  await model.click()
  await expect(model).toHaveAttribute('aria-pressed', 'true')
  await expect(undo).toBeVisible()
  await expect(undo).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
})

test('restoring on a narrow phone keeps one Undo in reach when changing modes and can dismiss it by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await gotoWorkspace(page)
  const age = control(page, 'retirementAge')
  await nudgeLever(page)
  await age.restore.click()
  const notice = page.getByTestId('review-restored-toast')
  const undo = page.getByTestId('review-restored-toast-undo')
  const close = page.getByTestId('review-restored-toast-close')
  const jump = page.getByTestId('group-jump')
  const inInputs = async () => {
    await expect(notice).toHaveCount(1)
    const panel = (await page.locator('#edit-panel-body').boundingBox())!
    for (const action of [undo, close, jump]) {
      await expect(action).toBeInViewport({ ratio: 1 })
      const box = (await action.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.y + box.height).toBeLessThanOrEqual(panel.y + 1)
    }
    await expectNoHorizontalOverflow(page)
  }
  await inInputs()
  await showCanvas(page)
  await expect(notice).toHaveCount(1)
  await expect(undo).toBeInViewport({ ratio: 1 })
  await showColumn(page)
  await inInputs()
  await undo.press('Enter')
  await expect(age.thumb).toHaveAttribute('aria-valuenow', '61')
  await expect(undo).toHaveCount(0)
  await age.restore.click()
  await inInputs()
  await close.press('Enter')
  await expect(notice).toHaveCount(0)
  await expect(page.getByTestId('edit-panel-title')).toBeFocused()
  await expect(age.thumb).toHaveAttribute('aria-valuenow', '60')
})

test('rotating with a slider focused keeps Inputs open and leaves the saved value in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const age = control(page, 'retirementAge')
  await age.thumb.press('ArrowRight')
  await expect(age.restore).toBeVisible()
  const rotate = async (width: number, height: number) => {
    await page.setViewportSize({ width, height })
    await expectViewportPanelMode(page)
    await waitForScrollSettled(page)
    await expect(age.thumb).toBeFocused()
    await expect(age.thumb).toBeInViewport({ ratio: 1 })
    await expect(age.restore).toBeInViewport({ ratio: 1 })
    await expect(age.thumb).toHaveAttribute('aria-valuenow', '61')
    await expectNoHorizontalOverflow(page)
  }
  await rotate(834, 1194)
  await rotate(568, 320)
  await age.restore.press('Enter')
  await expect(age.thumb).toBeFocused()
  await expect(age.thumb).toHaveAttribute('aria-valuenow', '60')
  await expect(page.getByTestId('review-restored-toast-undo')).toBeInViewport({ ratio: 1 })
})
