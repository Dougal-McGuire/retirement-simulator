import type { Page } from '@playwright/test'
import {
  expect,
  test,
  gotoWorkspace,
  openPlanMenu,
  waitForResults,
  nudgeLever,
  successRate,
  expectNoHorizontalOverflow,
} from './helpers/workspace'

// Keep a single *real* simulation at the worker boundary. Check exactly
// what is visible while that run is outstanding, independent of CPU speed.
async function holdRun(page: Page, age: number) {
  const request = await page.evaluateHandle((age) => {
    const original = Worker.prototype.postMessage
    const state: { send: (() => void) | null } = { send: null }
    Worker.prototype.postMessage = new Proxy(original, {
      apply(target, worker, [message, ...rest]) {
        if (message?.params?.retirementAge === age && message.params.simulationRuns === 500) {
          Worker.prototype.postMessage = original
          state.send = () => Reflect.apply(target, worker, [message, ...rest])
          return
        }
        return Reflect.apply(target, worker, [message, ...rest])
      },
    })
    return state
  }, age)
  return {
    async held() {
      await expect.poll(() => request.evaluate((state) => Boolean(state.send))).toBe(true)
    },
    async release() {
      await request.evaluate((state) => state.send?.())
      await request.dispose()
      await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated', {
        timeout: 30000,
      })
    },
  }
}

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
