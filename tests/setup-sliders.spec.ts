import type { Page } from '@playwright/test'
import { test, expect, expectNoHorizontalOverflow, readPersistedState } from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

function slider(page: Page, id: string) {
  return {
    entry: page.locator(`#${id}-input`),
    track: page.locator(`#${id}`).getByRole('slider'),
    increase: page.getByTestId(id + '-increase'),
    decrease: page.getByTestId(id + '-decrease'),
    correction: page.locator(`#${id}-error`),
    revert: page.getByTestId(id + '-revert'),
  }
}

test('type a retirement age in setup, return from a refused entry and keep the timeline in step', async ({
  page,
}) => {
  const { preview, overview, dialog, edit } = await setup(page, 'de', 1194, 834)
  const { entry, track, correction, increase } = slider(page, 'retirementAge')
  await expect(entry).toHaveAccessibleName('Ruhestand mit')
  await entry.fill('64')
  await entry.press('Enter')
  await expect(track).toHaveAttribute('aria-valuenow', '64')
  const timeline = page.getByTestId('wizard-timeline-chip')
  await expect(timeline).toContainText('9 Jahre')
  await entry.fill('58')
  await entry.fill('585')
  await overview.tap()
  await expect(dialog.getByTestId('setup-entry-retirementAge-input')).toContainText('585')
  await expect(dialog.getByTestId('setup-entry-retirementAge-input')).toContainText('64')
  await edit.tap()
  await expect(entry).toBeFocused()
  await expect(track).toHaveAttribute('aria-valuenow', '64')
  await expect(entry).toHaveValue('585')
  await expect(correction).toContainText('56')
  await expect(correction).toContainText('89')
  await expect(timeline).toHaveAttribute('data-stale', 'true')
  await expect(preview).toHaveAttribute('data-success-rate', '')
  await entry.press('Escape')
  await expect(entry).toHaveValue('64')
  await increase.tap()
  await expect(entry).toHaveValue('65')
  await expect(timeline).toContainText('10 Jahre')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/)
  expect((await readPersistedState(page))?.working?.retirementAge).toBe(65)
})

test('setup respects the feasible retirement dates when other age fields move', async ({
  page,
}) => {
  const { current, steps } = await setup(page, 'en', 320, 740)
  const { entry, increase, correction, track } = slider(page, 'retirementAge')
  await expect(entry).toHaveValue('60')
  await current.fill('63')
  await current.blur()
  await entry.fill('61')
  await steps.nth(1).tap()
  await expect(entry).toBeFocused()
  await expect(correction).toContainText('64')
  await expect(track).toHaveAttribute('aria-valuenow', '60')
  await entry.press('Escape')
  await expect(entry).toHaveValue('60')
  await increase.tap()
  await expect(entry).toHaveValue('64')
  await expect(page.getByTestId('wizard-timeline-issues')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  await steps.nth(1).tap()
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
})

test('market rates retain hundredths in setup through reload, touch steps and refused text', async ({
  page,
}) => {
  const { preview, steps } = await setup(page, 'de', 390, 844)
  await steps.last().tap()
  const roi = slider(page, 'averageROI')
  const inflation = slider(page, 'averageInflation')
  await expect(roi.entry).toHaveAccessibleName('Rendite pro Jahr')
  await roi.entry.fill('7,04')
  await inflation.entry.fill('2.51')
  await inflation.entry.blur()
  await expect(roi.track).toHaveAttribute('aria-valuenow', '7.04')
  await expect(roi.track).toHaveAttribute('aria-valuetext', /7,04\s*%/)
  await expect(inflation.entry).toHaveValue('2,51')
  await expect(page.locator('.setup-real-return strong')).toHaveText(/4,42\s*%/)
  await page.reload()
  await expect(roi.entry).toHaveValue('7,04')
  await expect(inflation.entry).toHaveValue('2,51')
  await roi.increase.tap()
  await expect(roi.entry).toHaveValue('7,29')
  await roi.track.press('ArrowRight')
  await expect(roi.entry).toHaveValue('7,54')
  await inflation.decrease.tap()
  await expect(inflation.entry).toHaveValue('2,41')
  await roi.entry.fill('7,555')
  await roi.entry.blur()
  await expect(roi.correction).toContainText('2 Nachkommastellen')
  await expect(page.locator('.setup-real-return strong')).toHaveText('—')
  await expect(preview).toHaveAttribute('data-success-rate', '')
  await roi.revert.tap()
  await expect(roi.entry).toHaveValue('7,54')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/)
  await expectNoHorizontalOverflow(page)
  const saved = await readPersistedState(page)
  expect(saved?.working?.averageROI).toBeCloseTo(0.0754)
  expect(saved?.working?.averageInflation).toBeCloseTo(0.0241)
})

test('setup distinguishes the full path count from its sample and accepts the whole workspace range', async ({
  page,
}) => {
  const { steps, preview } = await setup(page, 'en', 568, 320)
  await steps.last().tap()
  const { entry, track, correction, revert, increase, decrease } = slider(page, 'simulationRuns')
  await expect(track).toHaveAttribute('aria-valuemax', '10000')
  const sample = page.getByTestId('setup-run-count')
  await entry.fill('10,000')
  await entry.press('Enter')
  await expect(track).toHaveAttribute('aria-valuenow', '10000')
  await expect(increase).toBeDisabled()
  await expect(sample).toContainText('300')
  await expect(sample).toContainText('10,000')
  await expect(entry).toHaveAccessibleDescription(/300.*10,000/)
  await expect(track).toHaveAccessibleDescription(/300.*10,000/)
  await decrease.tap()
  await expect(track).toHaveAttribute('aria-valuenow', '9900')
  await entry.fill('123')
  await entry.press('Enter')
  await expect(preview).toContainText('123 paths')
  await expect(sample).toContainText('123')
  await expect(sample).not.toContainText('300')
  for (const raw of ['12', '200.5', '2e3', '10,001']) {
    await entry.fill(raw)
    await entry.blur()
    await expect(correction).toContainText('123')
    await expect(preview).toHaveAttribute('data-success-rate', '')
    await expect(entry).toHaveValue(raw)
    await expect(sample).toHaveCount(0)
    await revert.tap()
    await expect(entry).toHaveValue('123')
  }
  await expectNoHorizontalOverflow(page)
  expect((await readPersistedState(page))?.working?.simulationRuns).toBe(123)
})

test('step buttons and arrow keys make the same reversible move from between two ticks', async ({
  page,
}) => {
  const { steps } = await setup(page, 'en', 1194, 834)
  await steps.last().click()
  const inflation = slider(page, 'averageInflation')
  await inflation.entry.fill('2.51')
  await inflation.entry.press('Enter')
  await inflation.track.press('ArrowUp')
  await expect(inflation.entry).toHaveValue('2.61')
  await inflation.decrease.tap()
  await expect(inflation.entry).toHaveValue('2.51')
  await inflation.track.press('PageUp')
  await expect(inflation.entry).toHaveValue('3.51')
  await inflation.track.press('Shift+ArrowLeft')
  await expect(inflation.entry).toHaveValue('2.51')
  const count = slider(page, 'simulationRuns')
  await count.entry.fill('123')
  await count.entry.press('Enter')
  await count.track.press('ArrowRight')
  await expect(count.entry).toHaveValue('223')
  await count.track.press('ArrowLeft')
  await expect(count.entry).toHaveValue('123')
  await count.track.press('End')
  await expect(count.track).toHaveAttribute('aria-valuenow', '10000')
  await count.entry.fill('10001')
  await count.entry.press('Enter')
  await expect(count.correction).toContainText('to 10,000')
})
