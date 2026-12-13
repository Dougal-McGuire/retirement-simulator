import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openPanel,
  duplicateActivePlan,
  openPlanMenu,
  readPersistedState,
  waitForResults,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

const number = (page: Page, key: string) => page.locator('#editor-' + key)
const value = async (page: Page, key: string) => (await readPersistedState(page))?.working?.[key]
const saved = async (page: Page, key: string) => (await readPersistedState(page))?.storedPlan?.[key]

test('a refused age entered one key at a time never leaves a valid prefix in the working copy', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = number(page, 'currentAge')
  await age.fill('')
  await age.pressSequentially('990')
  await expect(age).toHaveValue('990')
  await age.press('Enter')
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => value(page, 'currentAge')).toBe(55)
  await expect(page.getByTestId('editor-timeline-issues')).toHaveCount(0)
  await age.focus()
  await age.press('Escape')
  await expect(age).toHaveValue('55')
  await expect(age).toBeFocused()
  await expect(age).not.toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await age.fill('48')
  await expect.poll(() => value(page, 'currentAge')).toBe(48)
  await age.fill('')
  await age.blur()
  await expect(age).toHaveValue('55')
  await expect.poll(() => value(page, 'currentAge')).toBe(55)
})

test('Escape restores both the assets and opening gain after typing zero without losing a different change', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const assets = number(page, 'currentAssets')
  const gain = number(page, 'initialUnrealizedGain')
  const savings = number(page, 'annualSavings')
  await gain.fill('40')
  await gain.blur()
  await savings.fill('51000')
  await savings.blur()
  await expect.poll(() => value(page, 'initialUnrealizedGain')).toBeCloseTo(180000)
  await assets.fill('0')
  await expect(gain).toBeDisabled()
  await assets.press('Escape')
  await expect(assets).toHaveValue('630.000')
  await expect(assets).toBeFocused()
  await expect(gain).toBeEnabled()
  await expect(gain).toHaveValue('40')
  await expect.poll(() => value(page, 'initialUnrealizedGain')).toBeCloseTo(180000)
  await expect.poll(() => value(page, 'annualSavings')).toBe(51000)
  await assets.fill('0')
  await assets.fill('700000')
  await assets.press('Enter')
  await expect(gain).toHaveValue('40')
  await expect.poll(() => value(page, 'initialUnrealizedGain')).toBeCloseTo(200000)
  await expectNoHorizontalOverflow(page)
})

test('a valid edit saved with the keyboard becomes the starting value for the next edit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = number(page, 'currentAge')
  await age.fill('47')
  await age.press('Control+s')
  await expect.poll(() => saved(page, 'currentAge')).toBe(47)
  await age.fill('50')
  await age.press('Escape')
  await expect(age).toHaveValue('47')
  await expect(age).toBeFocused()
  await expect.poll(() => value(page, 'currentAge')).toBe(47)
  await age.fill('49')
  await age.press('Enter')
  await age.fill('46')
  await age.press('Escape')
  await expect(age).toHaveValue('49')
  await expect.poll(() => value(page, 'currentAge')).toBe(49)
  await waitForResults(page)
})

test('an unfinished percentage never sends the saved plan a plausible prefix', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'savings')
  const gain = number(page, 'initialUnrealizedGain')
  await gain.fill('40')
  await gain.blur()
  await gain.fill('')
  await gain.pressSequentially('-100')
  await gain.blur()
  await expect(gain).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => value(page, 'initialUnrealizedGain')).toBeCloseTo(180000)
  await gain.focus()
  await gain.press('Escape')
  await expect(gain).toHaveValue('40')
  await expect(gain).toBeFocused()
  await gain.fill('15,5')
  await gain.press('Escape')
  await expect(gain).toHaveValue('40')
  await expect.poll(() => value(page, 'initialUnrealizedGain')).toBeCloseTo(180000)
})

test('Save and the keyboard shortcut return to a refused field and leave the rest of the draft alone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = number(page, 'currentAge')
  const at = number(page, 'retirementAge-input')
  await at.fill('62')
  await at.press('Enter')
  await age.fill('143')
  await age.blur()
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  await page.getByTestId('command-save').click()
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('143')
  expect(await saved(page, 'retirementAge')).toBe(60)
  expect(await value(page, 'retirementAge')).toBe(62)
  await age.press('Escape')
  await openPanel(page, 'market')
  const returnRate = number(page, 'averageROI-input')
  await returnRate.fill('13.53')
  await returnRate.blur()
  await expect(returnRate).toHaveAttribute('aria-invalid', 'true')
  await page.getByTestId('edit-panel-toggle').click()
  await expect(returnRate).not.toBeVisible()
  await page.keyboard.press('Control+s')
  await expect(returnRate).toBeFocused()
  await expect(returnRate).toHaveValue('13.53')
  expect(await saved(page, 'retirementAge')).toBe(60)
  await returnRate.fill('7.52')
  await returnRate.press('Control+s')
  await expect.poll(() => saved(page, 'retirementAge')).toBe(62)
  await expect.poll(() => saved(page, 'averageROI')).toBeCloseTo(0.0752, 6)
})

test('the first invalid edit does not produce a Saved confirmation, and can be reset by touch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  const age = number(page, 'currentAge')
  await age.fill('120')
  await age.blur()
  const fix = page.getByTestId('bar-check-assumption')
  await expect(fix).toBeVisible()
  await page.getByTestId('section-link-result').click()
  await fix.click()
  await expect(age).toBeFocused()
  const revert = page.getByTestId('editor-currentAge-revert')
  await expect(revert).toHaveText('55')
  await expect(revert).toHaveAccessibleName('Wieder 55 verwenden')
  await expect(page.getByTestId('edit-person')).not.toContainText('Eingabe prüfen')
  await revert.click()
  await expect(age).toHaveValue('55')
  await expect(fix).toHaveCount(0)
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('a folded group retains a rejected rate until it is fixed, even with other changes waiting', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  await number(page, 'retirementAge-input').fill('64')
  await openPanel(page, 'market')
  const risk = number(page, 'roiVolatility-input')
  await risk.fill('30,1')
  await risk.blur()
  await page.getByTestId('edit-market').click()
  await expect(risk).toBeHidden()
  await expect(page.getByTestId('edit-market')).toContainText('Eingabe prüfen')
  await page.getByTestId('command-save').click()
  await expect(risk).toBeFocused()
  await expect(risk).toHaveValue('30,1')
  await expect(risk).toHaveAttribute('aria-invalid', 'true')
  expect(await saved(page, 'retirementAge')).toBe(60)
  await page.getByTestId('editor-roiVolatility-revert').click()
  await expect(risk).toHaveValue('15')
  await expect(risk).toBeFocused()
  await expect(page.getByTestId('edit-market')).not.toContainText('Eingabe prüfen')
  await page.getByTestId('command-save').click()
  await expect.poll(() => saved(page, 'retirementAge')).toBe(64)
  await expect.poll(() => saved(page, 'roiVolatility')).toBeCloseTo(0.15)
})

test('phone export returns from Tools to the rejected assumption instead of creating a report', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await openPanel(page, 'savings')
  const input = number(page, 'annualSavingsGrowthRate')
  await input.fill('27')
  await input.blur()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await page.getByTestId('section-link-result').click()
  await page.getByTestId('dashboard-tools').click()
  const exports: string[] = []
  page.on('download', (download) => exports.push(download.suggestedFilename()))
  await page.getByRole('dialog').getByTestId('generate-report').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('27')
  await expect(input).toBeInViewport({ ratio: 1 })
  const back = page.getByTestId('editor-annualSavingsGrowthRate-revert')
  await expect(back).toBeInViewport({ ratio: 1 })
  await back.click()
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  await expectNoHorizontalOverflow(page)
  expect(exports).toEqual([])
})

test('saving during a plan switch reopens the invalid field, discarding really switches and clears it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  await openPanel(page, 'person')
  const age = number(page, 'legalRetirementAge')
  await age.fill('102')
  await age.blur()
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  const switchBack = async () => {
    await page.getByTestId('section-link-result').click()
    await openPlanMenu(page)
    await page.getByTestId('plan-menu-option-plan-base').click()
    await expect(page.getByTestId('plan-switch-guard')).toBeVisible()
  }
  await switchBack()
  await page.getByTestId('plan-switch-save').click()
  await expect(page.getByTestId('plan-switch-guard')).toHaveCount(0)
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan 2')
  await expect(age).toBeFocused()
  await expect(age).toHaveValue('102')
  await expect(age).toBeInViewport({ ratio: 1 })
  await switchBack()
  await page.getByTestId('plan-switch-discard').click()
  await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Base plan')
  await openPanel(page, 'person')
  await expect(age).toHaveValue('67')
  await expect(page.getByTestId('bar-check-assumption')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('duplicating a plan does not let a refused number slip into a new plan', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = number(page, 'currentAge')
  await age.fill('141')
  await age.blur()
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  const menu = await openPlanMenu(page)
  await menu.getByTestId('plan-menu-duplicate').click()
  await expect(age).toBeFocused()
  await expect(page.locator('#plan-menu-duplicate-name')).toHaveCount(0)
  await age.fill('57')
  await age.press('Enter')
  await duplicateActivePlan(page)
  await expect.poll(() => saved(page, 'currentAge')).toBe(57)
})

test('discard skips the refused text and Undo brings back only the usable edits', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const age = number(page, 'currentAge')
  const at = number(page, 'retirementAge-input')
  await at.fill('65')
  await age.fill('130')
  await age.blur()
  await expect(age).toHaveAttribute('aria-invalid', 'true')
  await page.getByTestId('command-discard').click()
  await expect(at).toHaveValue('60')
  await expect(age).toHaveValue('55')
  await expect(age).not.toHaveAttribute('aria-invalid', 'true')
  await page.getByTestId('plan-discarded-toast-undo').click()
  await expect(at).toHaveValue('65')
  await expect(age).toHaveValue('55')
  await expect(page.getByTestId('editor-currentAge-revert')).toHaveCount(0)
})

test('a short phone shows the rejected entry, its full correction and the tap target together', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  const check = async (key: string, raw: string) => {
    const input = number(page, key)
    const message = page.getByTestId('editor-' + key + '-validation-message')
    const revert = page.getByTestId('editor-' + key + '-revert')
    await input.fill(raw)
    await input.press('Enter')
    await expect(input).toHaveValue(raw)
    await expect(input).toBeFocused()
    await expect(message).toBeVisible()
    await expect(revert).toHaveAccessibleName(/Wieder/)
    await expect
      .poll(() =>
        input.evaluate((field) => {
          const body = field.closest('.ws-panel-body')!.getBoundingClientRect()
          const band = field.closest('.ws-group')!.querySelector('h3')!.getBoundingClientRect()
          const correction = field
            .parentElement!.parentElement!.querySelector('.ws-number-correction')!
            .getBoundingClientRect()
          return (
            field.getBoundingClientRect().top >= Math.max(body.top, band.bottom) - 1 &&
            correction.bottom <= body.bottom + 1
          )
        })
      )
      .toBe(true)
    const box = await revert.boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.width).toBeGreaterThanOrEqual(44)
    await revert.click()
    await expect(input).toBeFocused()
    await expect(message).toHaveCount(0)
  }
  await check('currentAge', '990')
  await openPanel(page, 'savings')
  await check('initialUnrealizedGain', '-100')
  await expectNoHorizontalOverflow(page)
})

test('an age warning spans the row so all three dates remain aligned and editable on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const a = number(page, 'currentAge')
  const b = number(page, 'endAge')
  const c = number(page, 'legalRetirementAge')
  await a.fill('175')
  await a.blur()
  await b.fill('140')
  await b.blur()
  await expect(a).toHaveAttribute('aria-invalid', 'true')
  await expect(b).toHaveAttribute('aria-invalid', 'true')
  const row = await Promise.all([a, b, c].map(async (field) => (await field.boundingBox())!.y))
  expect(Math.max(...row) - Math.min(...row)).toBeLessThan(1)
  await expect(page.getByTestId('editor-currentAge-validation-message')).toBeVisible()
  expect(
    (await page.getByTestId('editor-currentAge-validation-message').boundingBox())!.width
  ).toBeGreaterThan(200)
  await page.getByTestId('editor-currentAge-revert').click()
  await expect(a).toHaveValue('55')
  await page.getByTestId('bar-check-assumption').click()
  await expect(b).toBeFocused()
  await b.press('Escape')
  await expect(page.getByTestId('bar-check-assumption')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('opening Inputs never steals focus back from a field chosen before the panel settles', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  const input = number(page, 'currentAge')
  await expect(input).toBeAttached()
  // Focus the visible input on the first frame after the tap. The
  // delayed heading focus otherwise interrupts a fast first edit.
  const next = await page.getByTestId('mode-edit').evaluate((toggle) => {
    if (!(toggle instanceof HTMLButtonElement)) throw new Error('Expected the Inputs button')
    toggle.click()
    return new Promise<string | undefined>((resolve) => {
      requestAnimationFrame(() => {
        const age = document.querySelector<HTMLInputElement>('#editor-currentAge')!
        age.focus()
        requestAnimationFrame(() => resolve(document.activeElement?.id))
      })
    })
  })
  expect(next).toBe('editor-currentAge')
  await expect(input).toBeFocused()
  await input.fill('')
  await page.keyboard.type('990')
  await expect(input).toHaveValue('990')
  await page.keyboard.press('Enter')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect.poll(() => value(page, 'currentAge')).toBe(55)
})

test('phone export waits for Tools to release focus before opening a rejected field', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  // Reproduce the race even on a fast machine by allowing the dialog to
  // finish closing after the editor has had time to render.
  await page.addStyleTag({
    content: `@keyframes tools-exit { from { opacity:1 } to { opacity:0 } }
      .workspace-settings[data-state="closed"] {animation: tools-exit 250ms linear both !important;}`,
  })
  await openPanel(page, 'savings')
  const input = number(page, 'annualSavingsGrowthRate')
  await input.fill('27')
  await input.blur()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await page.getByTestId('section-link-result').click()
  const tools = page.getByTestId('dashboard-tools')
  await tools.click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByTestId('generate-report')).toBeFocused()
  const moved = await tools.evaluateHandle((button) => {
    const state = { menu: false }
    button.addEventListener(
      'focus',
      () => {
        state.menu = true
      },
      { once: true }
    )
    return state
  })
  await modal.getByTestId('generate-report').click()
  await expect(modal).toHaveCount(0)
  await expect(input).toBeFocused()
  expect(await moved.evaluate((state) => state.menu)).toBe(false)
  await expect(input).toHaveValue('27')
  await input.press('Escape')
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  await tools.click()
  await expect(modal).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tools).toBeFocused()
})
