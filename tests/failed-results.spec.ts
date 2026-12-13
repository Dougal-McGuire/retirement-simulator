import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openSection,
  readPersistedState,
  successRate,
  test,
  waitForLeversMeasured,
  waitForResults,
  nudgeLever,
} from './helpers/workspace'

/** Fail only the next user-requested run. The real worker calculates the retry. */
async function failNextRun(page: Page, when: 'age' | 'switch') {
  await page.evaluate((when) => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = new Proxy(send, {
      apply(target, worker, [message, ...args]) {
        const next = message?.params
        if (
          next &&
          (when === 'age'
            ? next.retirementAge === 61
            : next.cashFlows.some(
                (entry: { id: string; enabled?: boolean }) =>
                  entry.id === 'demo-inheritance' && entry.enabled === false
              ))
        ) {
          Worker.prototype.postMessage = send
          throw new Error('Requested simulation interrupted')
        }
        return Reflect.apply(target, worker, [message, ...args])
      },
    })
  }, when)
}

test('a failed plan cannot leave stale impact figures, progress or advice behind a phone edit', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en')
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/simulation/)
  await waitForResults(page)
  const before = await readPersistedState(page)
  const rate = await successRate(page)
  await openSection(page, 'levers')
  const levers = await waitForLeversMeasured(page)
  const flows = page.getByTestId('uncertain-flows')
  const guidance = page.getByTestId('recommendations')
  await flows.scrollIntoViewIfNeeded()
  await expect(flows).toHaveAttribute('data-measure', 'ready', { timeout: 60000 })
  const toggle = flows.locator('[data-flow-id="demo-inheritance"]').getByRole('switch')
  await toggle.evaluate((button) => button.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const switchTop = () => toggle.evaluate((button) => button.getBoundingClientRect().top)
  const beforeSwitch = await switchTop()
  await failNextRun(page, 'switch')
  await toggle.click()
  const dock = page.getByTestId('result-dock')
  await expect(dock.getByTestId('projection-issue')).toBeInViewport({ ratio: 0.99 })
  await expect(dock.getByTestId('projection-issue')).toContainText('out of date')
  await expect(dock.getByTestId('success-pill')).toBeHidden()
  await expect(dock.getByTestId('end-assets')).toBeHidden()
  await expect(dock.getByTestId('run-button')).toBeInViewport({ ratio: 0.99 })
  await expect(toggle).not.toBeChecked()
  await expect.poll(async () => Math.abs((await switchTop()) - beforeSwitch)).toBeLessThan(3)
  const draft = await readPersistedState(page)
  expect(draft?.storedPlan).toEqual(before?.storedPlan)
  for (const list of [levers, flows]) {
    await expect(list).toHaveAttribute('data-measure', 'blocked')
    await expect(list.getByTestId('impact-progress')).toHaveCount(0)
    await expect(list.getByRole('button', { name: 'Retry calculation' })).toBeVisible()
    await expect(list.locator('.ws-levers-effect-result')).toHaveCount(0)
  }
  await expect(levers.getByTestId('stress-lever-baseline')).toBeHidden()
  await expect(levers.getByTestId('stress-lever-apply').first()).toBeDisabled()
  await expect(levers.getByTestId('stress-lever-save').first()).toBeDisabled()
  await expect(guidance.locator('[data-recommendation]')).toBeHidden()
  await expectNoHorizontalOverflow(page)

  await flows.getByTestId('impact-retry').click()
  await expect(flows).toHaveAttribute('data-measure', 'ready', { timeout: 60000 })
  await expect(flows.getByRole('heading').first()).toBeFocused()
  await expect(toggle).not.toBeChecked()
  await expect(flows.getByTestId('uncertain-flow-delta')).toHaveCount(4)
  await expect(dock.getByTestId('projection-issue')).toHaveCount(0)
  await waitForResults(page)
  expect(await successRate(page)).not.toBe(rate)
  expect(await readPersistedState(page)).toEqual(draft)
  await expect(levers.getByTestId('impact-retry')).toHaveCount(0)
  await toggle.click()
  await expect.poll(() => successRate(page)).toBe(rate)
})

test('a compact retry control fits the landscape dock and restores the edited projection', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  const initial = await successRate(page)
  await failNextRun(page, 'age')
  await nudgeLever(page)
  const dock = page.getByTestId('result-dock')
  const notice = dock.getByTestId('projection-issue')
  const retry = dock.getByTestId('run-button')
  await expect(notice).toBeInViewport({ ratio: 0.99 })
  await expect(retry).toBeInViewport({ ratio: 0.99 })
  expect(
    await dock.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const alert = el.querySelector('[data-testid=projection-issue]')!.getBoundingClientRect()
      const button = el.querySelector('[data-testid=run-button]')!.getBoundingClientRect()
      return (
        button.top >= box.top - 1 &&
        button.bottom <= box.bottom + 1 &&
        alert.right <= button.left + 1 &&
        button.height >= 44
      )
    })
  ).toBe(true)
  await expectNoHorizontalOverflow(page)
  await retry.click()
  await waitForResults(page)
  await expect.poll(() => successRate(page)).not.toBe(initial)
  await expect(notice).toHaveCount(0)
  expect((await readPersistedState(page))?.working?.retirementAge).toBe(61)
})

test('a missing initial result offers an immediate retry and unlocks both the plan and the trial', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = new Proxy(send, {
      apply(target, worker, [message, ...args]) {
        if (message?.params?.retirementAge === 60) {
          Worker.prototype.postMessage = send
          throw new Error('Initial projection interrupted')
        }
        return Reflect.apply(target, worker, [message, ...args])
      },
    })
  })
  await page.goto('/de/simulation#levers')
  const levers = page.getByTestId('lever-list')
  await expect(levers).toHaveAttribute('data-measure', 'blocked', { timeout: 30000 })
  const retry = levers.getByTestId('impact-retry')
  await expect(retry).toBeVisible()
  await expect(levers.getByTestId('impact-progress')).toHaveCount(0)
  await expect(levers.getByTestId('stress-lever-delta')).toHaveCount(0)
  await expect(page.getByTestId('projection-issue')).toContainText('fehlgeschlagen')
  await openSection(page, 'result')
  await expect(page.getByTestId('projection-dates').locator('dd')).toHaveText(['55', '60', '90'])
  await expect(page.getByTestId('kpi-strip')).toHaveCount(0)
  await expect(page.getByTestId('projection-issue')).toContainText('fehlgeschlagen')
  await openSection(page, 'levers')
  await retry.press('Enter')
  await waitForResults(page)
  await expect(page.getByTestId('projection-dates')).toHaveCount(0)
  await waitForLeversMeasured(page)
  await expect(page.getByTestId('projection-issue')).toHaveCount(0)
  await expect(levers.getByTestId('stress-lever-delta')).toHaveCount(3)
  await page.getByTestId('combine-levers').click()
  await expect(page.getByTestId('combined-outcome')).toHaveAttribute('data-rate', /\d/, {
    timeout: 45000,
  })
})

test('the desktop result has one visible retry and distinguishes the last chart from the draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await gotoWorkspace(page, '/de/simulation')
  const chart = page.getByTestId('fan-chart')
  const verdict = page.getByTestId('verdict')
  const original = await successRate(page)
  await failNextRun(page, 'age')
  await nudgeLever(page)
  await expect(verdict.getByRole('alert')).toContainText('Ergebnis veraltet')
  await expect(verdict).toContainText('letzten Berechnung')
  await expect(page.locator('.workspace-error')).toHaveCount(0)
  await expect(page.getByTestId('success-delta')).toBeHidden()
  await expect(page.getByTestId('end-assets-delta')).toBeHidden()
  await expect(chart).toBeVisible()
  await expect(chart).not.toHaveAttribute('data-ghost', 'true')
  await expect(page.getByTestId('success-pill')).toBeHidden()
  const retry = page.getByRole('button', { name: 'Wiederholen', exact: true })
  await expect(retry).toHaveCount(1)
  await expect(retry).toBeInViewport({ ratio: 0.99 })
  await retry.press('Enter')
  await expect(verdict).toBeFocused()
  await waitForResults(page)
  await expect(verdict.getByRole('alert')).toHaveCount(0)
  await expect(verdict).toBeFocused()
  await expect(page.getByTestId('success-delta')).toBeVisible()
  await expect(chart).toHaveAttribute('data-ghost', 'true')
  expect(await successRate(page)).not.toBe(original)
})
