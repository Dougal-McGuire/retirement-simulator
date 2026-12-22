import type { Page } from '@playwright/test'
import {
  expect,
  test,
  gotoWorkspace,
  holdRun,
  openPlanMenu,
  openPanel,
  readPersistedState,
  waitForResults,
  nudgeLever,
  successRate,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

async function twoPlans(page: Page) {
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const data = JSON.parse(localStorage.getItem(key)!)
    const base = data.state.plans[0]
    data.state.plans.push({
      ...base,
      id: 'later',
      name: 'Later',
      nameKey: undefined,
      params: { ...base.params, retirementAge: 66 },
    })
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await waitForResults(page)
  await expect(page.getByTestId('fan-chart')).toBeVisible()
}

async function select(page: Page, id: string) {
  const menu = await openPlanMenu(page)
  await menu.getByTestId(`plan-menu-option-${id}`).click()
  await expect(menu).toHaveCount(0)
}

const readFigures = async (page: Page) => ({
  rate: (await successRate(page))!,
  end: (await page.getByTestId('end-assets').getAttribute('data-value'))!,
})

async function expectFigures(page: Page, figures: Awaited<ReturnType<typeof readFigures>>) {
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', figures.rate)
  await expect(page.getByTestId('end-assets')).toHaveAttribute('data-value', figures.end)
  await expect(page.getByTestId('fan-chart')).toBeVisible()
}

for (const width of [390, 768, 1194]) {
  test(`an unseen plan never borrows the previous plan's figures at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 768 ? 1024 : 834 })
    await twoPlans(page)
    const previous = await readFigures(page)
    const chart = page.locator('#result .ws-fan').first()
    const height = await chart.evaluate((el) => el.clientHeight)
    const run = await holdRun(page, 66)
    await select(page, 'later')
    await run.held()
    await expect(page.getByTestId('plan-menu-trigger')).toHaveText('Later')
    await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'running')
    await expect(page.getByTestId('success-pill')).not.toHaveAttribute('data-value')
    await expect(page.getByTestId('end-assets')).not.toHaveAttribute('data-value')
    await expect(page.getByTestId('fan-chart')).toHaveCount(0)
    await expect(
      page.locator(
        '[data-testid$="success-pill"][data-value], [data-testid$="end-assets"][data-value]'
      )
    ).toHaveCount(0)
    await expect(page.getByTestId('dock-chart').locator('svg')).toHaveCount(0)
    if (width === 390) {
      await expect(page.getByTestId('result-dock')).toContainText('Retire at 66')
      await expect(page.getByTestId('dock-chart')).toContainText('Calculating')
      await expect(page.getByTestId('dock-chart')).toHaveAccessibleName(
        /Calculating.*Go to the chart/
      )
    }
    const marker = chart.locator('[data-marker="retirement"]')
    await expect(marker).toContainText('66')
    await expect(marker).toBeInViewport({ ratio: 1 })
    await expect.poll(() => chart.evaluate((el) => el.clientHeight)).toBe(height)
    await expectNoHorizontalOverflow(page)
    await run.release()
    await waitForResults(page)
    await expect(page.getByTestId('fan-chart')).toBeVisible()
    await expect(page.getByTestId('fan-chart').locator('[data-marker="retirement"]')).toContainText(
      '66'
    )
    expect((await readFigures(page)).end).not.toBe(previous.end)
  })
}

test('returning to a plan restores the correct chart and figures before the worker replies', async ({
  page,
}) => {
  await twoPlans(page)
  const base = await readFigures(page)
  await select(page, 'later')
  await expect(page.getByTestId('end-assets')).toHaveAttribute('data-value', /\d/)
  await expect.poll(async () => (await readFigures(page)).end).not.toBe(base.end)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  const run = await holdRun(page, 60)
  await select(page, 'plan-base')
  await run.held()
  await expectFigures(page, base)
  await expect(page.getByTestId('fan-chart').locator('[data-marker="retirement"]')).toContainText(
    '60'
  )
  await run.release()
  await expectFigures(page, base)
})

test('reverting and undoing a draft both show their own recent figures during recalculation', async ({
  page,
}) => {
  await gotoWorkspace(page)
  const base = await readFigures(page)
  await nudgeLever(page)
  await expect(page.getByTestId('end-assets')).not.toHaveAttribute('data-value', base.end)
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  const draft = await readFigures(page)
  const revert = await holdRun(page, 60)
  await page.getByTestId('command-discard').click()
  await revert.held()
  await expectFigures(page, base)
  await revert.release()
  const undo = await holdRun(page, 61)
  await page.getByTestId('plan-discarded-toast-undo').click()
  await undo.held()
  await expectFigures(page, draft)
  await expect(page.getByTestId('fan-chart').locator('[data-marker="retirement"]')).toContainText(
    '61'
  )
  await expect(page.getByTestId('fan-ghost')).toHaveCount(1)
  await undo.release()
  await expectFigures(page, draft)
})

test('saving during a calculation removes the previous figures until the new run finishes', async ({
  page,
}) => {
  await gotoWorkspace(page)
  const previous = await readFigures(page)
  const run = await holdRun(page, 61)
  await nudgeLever(page)
  await run.held()
  // While comparing inputs the working chart stays in place and is
  // marked previous. Once saved it no longer describes the selected plan.
  await expectFigures(page, previous)
  await page.getByTestId('command-save').click()
  await expect(page.getByTestId('result-bar')).not.toHaveAttribute('data-dirty', 'true')
  await expect(page.getByTestId('end-assets')).not.toHaveAttribute('data-value')
  await expect(page.getByTestId('fan-chart')).toHaveCount(0)
  await run.release()
  await waitForResults(page)
  await expect(page.getByTestId('fan-chart').locator('[data-marker="retirement"]')).toContainText(
    '61'
  )
  expect((await readFigures(page)).end).not.toBe(previous.end)
})

test('the saved line, difference and review survive a long draft without rerunning the saved plan', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const base = await readFigures(page)
  const plan = await readPersistedState(page)
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = new Proxy(send, {
      apply(target, worker, [job, ...args]) {
        // The return checks of the saved plan may still be queued on a slow
        // machine. They ask for another return, never for the plan itself.
        const { annualSavings, averageROI } = job?.params ?? {}
        if (annualSavings === 48000 && averageROI === 0.07)
          document.body.dataset.savedRun = 'requested'
        return Reflect.apply(target, worker, [job, ...args])
      },
    })
  })
  await openPanel(page, 'savings')
  const annual = page.locator('#editor-annualSavings')
  const chart = page.getByTestId('fan-chart')
  for (const amount of [48001, 48100, 48500, 49000, 50000, 51000, 49000, 52000, 53000]) {
    const previous = await readFigures(page)
    await annual.fill(String(amount))
    await annual.blur()
    await expect(page.getByTestId('end-assets')).not.toHaveAttribute('data-value', previous.end)
    await waitForResults(page)
    const current = await readFigures(page)
    await expect(chart).toHaveAttribute('data-ghost', 'true')
    await expect(page.getByTestId('end-assets-delta')).toHaveAttribute(
      'data-value',
      String(Number(current.end) - Number(base.end))
    )
    await expect(page.getByTestId('success-delta')).toBeVisible()
  }
  await page.getByTestId('bar-dirty').click()
  const review = page.getByTestId('draft-review')
  await expect(review.getByTestId('review-saved')).toHaveAttribute('data-end', base.end)
  await expect(review.getByTestId('review-saved')).toHaveAttribute('data-rate', base.rate)
  await page.keyboard.press('Escape')
  await expect(review).toHaveCount(0)
  expect((await readPersistedState(page))?.storedPlan).toEqual(plan?.storedPlan)
  await expect(page.locator('body')).not.toHaveAttribute('data-saved-run', 'requested')
  const held = await holdRun(page, 60)
  await page.getByTestId('command-discard').click()
  await held.held()
  await expectFigures(page, base)
  await held.release()
  await waitForResults(page)
  await expect(chart).not.toHaveAttribute('data-ghost', 'true')
})

test('one saved comparison can be retried from the chart or review without losing a reloaded draft', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  const base = await readFigures(page)
  await nudgeLever(page)
  await expect(page.getByTestId('end-assets')).not.toHaveAttribute('data-value', base.end)
  await waitForResults(page)
  const draft = await readFigures(page)
  const before = await readPersistedState(page)
  await page.addInitScript(() => {
    let count = 0
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = new Proxy(send, {
      apply(target, worker, [job, ...args]) {
        if (job?.params?.retirementAge === 60) {
          count++
          document.body.dataset.savedRuns = String(count)
          if (count < 3) throw new Error('Interrupted saved comparison')
        }
        return Reflect.apply(target, worker, [job, ...args])
      },
    })
  })
  await page.reload()
  await waitForResults(page)
  const chart = page.getByTestId('fan-chart')
  const retry = page.getByTestId('saved-comparison-retry')
  await expect(retry).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-saved-runs', '1')
  await expect(page.getByTestId('projection-issue')).toHaveCount(0)
  await expectFigures(page, draft)
  await expect(chart).not.toHaveAttribute('data-ghost', 'true')
  await expect(page.getByTestId('end-assets-delta')).toBeHidden()
  await retry.click()
  await expect(page.locator('body')).toHaveAttribute('data-saved-runs', '2')
  await expect(retry).toBeVisible()
  await page.getByTestId('bar-dirty').click()
  const review = page.getByTestId('draft-review')
  const saved = review.getByTestId('review-saved')
  await expect(review.getByTestId('review-draft')).toHaveAttribute('data-end', draft.end)
  await saved.getByRole('button', { name: 'Retry comparison' }).press('Enter')
  await expect(saved).toHaveAttribute('data-end', base.end)
  await expect(saved).toBeFocused()
  await expect(page.locator('body')).toHaveAttribute('data-saved-runs', '3')
  await page.keyboard.press('Escape')
  await expect(review).toHaveCount(0)
  await expect(retry).toHaveCount(0)
  await expect(chart).toHaveAttribute('data-ghost', 'true')
  await expectFigures(page, draft)
  await expect(page.getByTestId('end-assets-delta')).toHaveAttribute(
    'data-value',
    String(Number(draft.end) - Number(base.end))
  )
  expect(await readPersistedState(page)).toEqual(before)
  await expectNoHorizontalOverflow(page)
})
