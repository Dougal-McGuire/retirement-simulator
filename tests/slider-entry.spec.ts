import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  leverSlider,
  readPersistedState,
  waitForResults,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

function field(page: Page, key: string) {
  const id = 'editor-' + key
  return {
    entry: page.locator('#' + id + '-input'),
    track: page.locator('#' + id).getByRole('slider'),
    restore: page.getByTestId(id + '-restore'),
    marker: page.getByTestId(id + '-saved'),
    warning: page.locator('#' + id + '-error'),
  }
}

test('type a retirement age between the step buttons, cancel or restore it, and keep the chart on the same plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  const { entry, track, restore } = field(page, 'retirementAge')
  await expect(entry).toHaveValue('60')
  await expect(entry).toHaveAccessibleName(/Ruhestand mit/)
  await expect(entry).toHaveAttribute('inputmode', 'numeric')
  const top = (await track.boundingBox())!.y
  const touch = await entry.boundingBox()
  expect(touch!.height).toBeGreaterThanOrEqual(44)
  expect(touch!.width).toBeGreaterThanOrEqual(44)
  await entry.fill('67')
  await entry.press('Enter')
  await expect(track).toHaveAttribute('aria-valuenow', '67')
  await expect(restore).toHaveText(/60/)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  expect((await track.boundingBox())!.y).toBeCloseTo(top, 0)
  await page.getByTestId('editor-retirementAge-decrease').click()
  await expect(entry).toHaveValue('66')
  await entry.fill('73')
  await expect(track).toHaveAttribute('aria-valuenow', '73')
  await entry.press('Escape')
  await expect(entry).toHaveValue('66')
  await expect(track).toHaveAttribute('aria-valuenow', '66')
  await expect(page.getByTestId('edit-person')).toBeVisible()
  expect((await readPersistedState(page))?.draft?.retirementAge).toBe(66)
  await restore.click()
  await expect(entry).toHaveValue('60')
  await expect(leverSlider(page)).toBeFocused()
  expect((await readPersistedState(page))?.draft).toBeNull()
  await expectNoHorizontalOverflow(page)
})

test('rejects fractional and unavailable ages without changing the last valid value or saving a partial edit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const { entry, track, warning } = field(page, 'retirementAge')
  await expect(entry).toBeVisible()
  await entry.fill('64')
  await entry.press('Tab')
  await expect(track).toHaveAttribute('aria-valuenow', '64')
  for (const raw of ['51', '90', '63.5', '66e0']) {
    await entry.fill(raw)
    await entry.press('Enter')
    await expect(entry).toHaveAttribute('aria-invalid', 'true')
    await expect(entry).toHaveValue(raw)
    await expect(warning).toBeInViewport()
    await expect(page.getByTestId('plan-editor-personal-stats-stale')).toBeVisible()
    await expect(warning).toContainText('56')
    await expect(warning).toContainText('89')
    await expect(warning).toContainText('64')
    await expect(track).toHaveAttribute('aria-valuenow', '64')
    await entry.press('Control+s')
    await expect(entry).toBeFocused()
    expect((await readPersistedState(page))?.storedPlan?.retirementAge).toBe(60)
  }
  await entry.blur()
  await expect(warning).toBeVisible()
  await entry.press('Escape')
  await expect(warning).toHaveCount(0)
  await expect(page.getByTestId('plan-editor-personal-stats-stale')).toHaveCount(0)
  await expect(entry).toHaveValue('64')
  await entry.fill('65')
  await entry.press('Control+s')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  expect((await readPersistedState(page))?.storedPlan?.retirementAge).toBe(65)
  await expectNoHorizontalOverflow(page)
})

test('exact percentages work between slider steps in German, including a pasted percent sign and both decimal separators', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'market')
  const roi = field(page, 'averageROI')
  const risk = field(page, 'roiVolatility')
  await expect(roi.entry).toHaveAttribute('inputmode', 'decimal')
  await expect(roi.entry).toHaveAccessibleName(/Rendite/)
  await roi.entry.fill('7,37 %')
  await roi.entry.press('Enter')
  await expect(roi.entry).toHaveValue('7,37')
  await expect(roi.track).toHaveAttribute('aria-valuenow', '7.37')
  await expect(roi.track).toHaveAttribute('aria-valuetext', /7,37/)
  expect((await readPersistedState(page))?.working?.averageROI).toBeCloseTo(0.0737, 6)
  await risk.entry.fill('14.63')
  await risk.entry.press('Tab')
  await expect(risk.track).toHaveAttribute('aria-valuetext', /14,63/)
  await expect(risk.entry).toHaveValue('14,63')
  await roi.restore.click()
  await expect(roi.entry).toHaveValue('7')
  await expect(risk.entry).toHaveValue('14,63')
  await expect(risk.restore).toBeVisible()
  await page.getByTestId('command-save').click()
  await expect(risk.restore).toHaveCount(0)
  await risk.track.press('End')
  await expect(risk.entry).toHaveValue('25')
  await expect(risk.restore).toContainText('14,63')
  await risk.restore.click()
  await expect(risk.entry).toHaveValue('14,63')
  await expectNoHorizontalOverflow(page)
})

test('small screens keep invalid percentages legible and replace them on a preset or a model switch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'market')
  const roi = field(page, 'averageROI')
  const risk = field(page, 'roiVolatility')
  await expect(roi.entry).toBeVisible()
  await roi.entry.fill('12')
  await expect(roi.track).toHaveAttribute('aria-valuenow', '12')
  await roi.entry.fill('12,30')
  await roi.entry.press('Enter')
  await expect(roi.entry).toHaveAttribute('aria-invalid', 'true')
  await expect(roi.warning).toContainText('12')
  await expect(roi.warning).toHaveText(/7\s*%/)
  await expect(roi.track).toHaveAttribute('aria-valuenow', '7')
  await expect(roi.warning).toBeInViewport()
  await expect(page.getByTestId('plan-editor-market-stats-stale')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await page.getByRole('button', { name: /Hohes Wachstum/ }).click()
  await expect(roi.entry).toHaveValue('9,5')
  await expect(risk.entry).toHaveValue('20')
  await expect(roi.warning).toHaveCount(0)
  await expect(page.getByTestId('plan-editor-market-stats-stale')).toHaveCount(0)
  await risk.entry.fill('8,125')
  await risk.entry.press('Enter')
  await expect(risk.entry).toHaveAttribute('aria-invalid', 'true')
  await expect(risk.track).toHaveAttribute('aria-valuenow', '20')
  await page.getByTestId('market-model-historical').click()
  await expect(roi.entry).toBeDisabled()
  await expect(risk.entry).toBeDisabled()
  await expect(risk.warning).toHaveCount(0)
  await page.getByTestId('market-model-monteCarlo').click()
  await expect(risk.entry).toBeEnabled()
  await expect(risk.entry).toHaveValue('20')
  await expectNoHorizontalOverflow(page)
})

test('the other market sliders accept exact values without jumping to a five-point step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'market')
  const guide = page.locator('#editor-glidePathEnabled')
  await guide.click()
  for (const [key, value] of [
    ['averageInflation', '2.73'],
    ['equityAllocationStart', '67'],
    ['equityAllocationEnd', '32'],
    ['equityFundExemption', '24'],
    ['inflationVolatility', '0.83'],
  ]) {
    if (key === 'equityFundExemption')
      await page.getByTestId('tax-block').locator('summary').first().click()
    if (key === 'inflationVolatility')
      await page.getByTestId('market-inflation-advanced').locator('summary').first().click()
    const { entry, track, restore } = field(page, key)
    await expect(entry).toBeVisible()
    await entry.fill(value)
    await entry.press('Enter')
    await expect(entry).toHaveValue(value)
    await expect(track).toHaveAttribute('aria-valuenow', value)
    await expect(restore).toBeVisible()
    expect((await readPersistedState(page))?.working?.[key]).toBeCloseTo(Number(value) / 100, 6)
    await expectNoHorizontalOverflow(page)
  }
  await page.getByTestId('command-save').click()
  // The deep link restores this section. Clicking a folded header while
  // it is opening would close it again.
  await expect(page).toHaveURL(/#result:market$/)
  await page.reload()
  await waitForResults(page)
  await expect(page.getByTestId('edit-market')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#plan-editor-market')).toBeVisible()
  await expect(field(page, 'averageInflation').entry).toHaveValue('2.73')
  await expect(field(page, 'equityAllocationStart').entry).toHaveValue('67')
  await expect(field(page, 'equityAllocationEnd').entry).toHaveValue('32')
})

test('entering a valid first edit and pressing Ctrl+S writes the number before the save shortcut', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page)
  const { entry, track, restore } = field(page, 'retirementAge')
  await expect(entry).toBeVisible()
  await entry.fill('68')
  await expect(page.getByTestId('command-save')).toBeVisible()
  await entry.press('Control+s')
  await expect(track).toHaveAttribute('aria-valuenow', '68')
  await expect(restore).toHaveCount(0)
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ storedPlan: { retirementAge: 68 }, draft: null })
  await entry.fill('71')
  await entry.press('Escape')
  await expect(track).toHaveAttribute('aria-valuenow', '68')
  await entry.fill('69')
  await entry.press('Enter')
  await entry.fill('72')
  await page.getByTestId('command-save').click()
  await expect
    .poll(() => readPersistedState(page))
    .toMatchObject({ storedPlan: { retirementAge: 72 }, draft: null })
})

test('an unfinished change to the current age can be fixed by typing the first valid retirement year', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const today = page.locator('#editor-currentAge')
  await today.fill('65')
  await today.blur()
  await expect(page.getByTestId('editor-timeline-issues')).toBeVisible()
  const { entry, track, warning } = field(page, 'retirementAge')
  await expect(entry).toBeVisible()
  await entry.fill('62')
  await entry.press('Enter')
  await expect(warning).toContainText('66')
  await expect(track).toHaveAttribute('aria-valuenow', '60')
  await entry.fill('66')
  await expect(track).toHaveAttribute('aria-valuenow', '66')
  await entry.press('Escape')
  await expect(entry).toHaveValue('60')
  await expect(page.getByTestId('editor-timeline-issues')).toBeVisible()
  await entry.fill('66')
  await entry.press('Enter')
  await expect(warning).toHaveCount(0)
  await expect(page.getByTestId('editor-timeline-issues')).toHaveCount(0)
  await expect(track).toHaveAttribute('aria-valuenow', '66')
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  await expectNoHorizontalOverflow(page)
})

test('preset highlights and the folded market summary reflect hundredths of a percentage point', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'market')
  const growth = page.getByRole('button', { name: /Hohes Wachstum/ })
  const inflation = page.getByRole('button', { name: /Notenbankziel/ })
  const summary = page.getByTestId('assumption-card-market')
  const roi = field(page, 'averageROI')
  const prices = field(page, 'averageInflation')
  await growth.click()
  await expect(growth).toHaveAttribute('aria-pressed', 'true')
  await roi.entry.fill('9,51')
  await roi.entry.press('Enter')
  await expect.soft(growth).toHaveAttribute('aria-pressed', 'false')
  await expect(summary).toContainText('9,51')
  await inflation.click()
  await expect(inflation).toHaveAttribute('aria-pressed', 'true')
  await prices.entry.fill('2,51')
  await prices.entry.press('Enter')
  await expect.soft(inflation).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('edit-market').click()
  await expect(summary).toContainText('2,51')
  await expectNoHorizontalOverflow(page)
})

test('an entry and its correction fit together above Save on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  const age = field(page, 'retirementAge')
  await page.getByTestId('editor-retirementAge-increase').click()
  const check = async (control: ReturnType<typeof field>, bad: string) => {
    const { entry, warning } = control
    await entry.click()
    await entry.fill(bad)
    await entry.press('Enter')
    await expect(entry).toBeFocused()
    await expect(entry).toHaveAttribute('aria-invalid', 'true')
    await expect.soft(entry).toBeInViewport({ ratio: 0.99 })
    await expect.soft(warning).toBeInViewport({ ratio: 0.99 })
    await expectNoHorizontalOverflow(page)
    await entry.press('Escape')
    await expect(warning).toHaveCount(0)
    await expect(entry).toBeInViewport({ ratio: 0.99 })
  }
  await check(age, '96')
  await expect(age.entry).toHaveValue('61')
  await openPanel(page, 'market')
  await check(field(page, 'roiVolatility'), '27,1')
  await expect(field(page, 'roiVolatility').entry).toHaveValue('15')
})

test('reapplying a preset replaces a refused number without changing other assumptions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'market')
  const growth = page.getByRole('button', { name: /Hohes Wachstum/ })
  const inflation = page.getByRole('button', { name: /Notenbankziel/ })
  const roi = field(page, 'averageROI')
  const prices = field(page, 'averageInflation')
  await growth.click()
  await inflation.click()
  await roi.entry.fill('12,34')
  await roi.entry.press('Enter')
  await expect(roi.warning).toBeVisible()
  await prices.entry.fill('7,01')
  await prices.entry.press('Enter')
  await expect(prices.warning).toBeVisible()
  await expect(growth).toHaveAttribute('aria-pressed', 'false')
  await expect(inflation).toHaveAttribute('aria-pressed', 'false')
  await growth.click()
  await expect(growth).toHaveAttribute('aria-pressed', 'true')
  await expect(roi.entry).toHaveValue('9,5')
  await expect(roi.warning).toHaveCount(0)
  await expect(prices.entry).toHaveValue('7,01')
  await expect(prices.warning).toBeVisible()
  await expect(inflation).toHaveAttribute('aria-pressed', 'false')
  await inflation.click()
  await expect(inflation).toHaveAttribute('aria-pressed', 'true')
  await expect(prices.entry).toHaveValue('2,5')
  await expect(prices.warning).toHaveCount(0)
  await expect(page.getByTestId('plan-editor-market-stats-stale')).toHaveCount(0)
})
