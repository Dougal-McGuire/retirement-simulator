import type { Page } from '@playwright/test'
import { test, expect, gotoWorkspace, readPersistedState } from './helpers/workspace'
test.use({ hasTouch: true })

async function budget(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#withdrawal`)
  const id = (k: string) => page.getByTestId(k)
  await id('withdrawal-tab-compare').tap()
  const ready = async () =>
    await expect(id('strategy-compare-table')).toHaveAttribute('aria-busy', 'false', {
      timeout: 60000,
    })
  await ready()
  await id('strategy-compare-budget').tap()
  const input = id('strategy-budget-target')
  const enter = async (text: string) => {
    await input.fill(text)
    await input.press('Enter')
    await ready()
  }
  const fixed = id('strategy-compare-table')
    .locator('tr[data-strategy="fixedReal"]')
    .getByTestId('strategy-compare-held')
  return { input, enter, fixed, ready, reset: id('strategy-budget-reset') }
}

async function recordRuns(page: Page) {
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = new Proxy(send, {
      apply(target, worker, [job, ...args]) {
        const { lifestyleFloorMonthlyReal: amount, retirementAge } = job?.params ?? {}
        if (amount > 0)
          document.body.dataset.budgetRuns =
            (document.body.dataset.budgetRuns ?? '') + `${retirementAge}:${amount}|`
        return Reflect.apply(target, worker, [job, ...args])
      },
    })
  })
  return () => page.locator('body').getAttribute('data-budget-runs')
}

test('revisiting an exact budget avoids another five runs, an edited plan still gets fresh counts', async ({
  page,
}) => {
  test.slow()
  const { input, enter, fixed, ready, reset } = await budget(page, 'de', 1194, 834)
  const table = page.getByTestId('strategy-compare-table')
  const counted = await recordRuns(page)
  const original = await readPersistedState(page)
  const active = table
    .locator('tr[data-strategy="vanguardDynamic"]')
    .getByTestId('strategy-compare-held')
  await expect(active).toContainText(/(?:^|\D)19 von 500/)
  await enter('5241,67')
  await expect(fixed).toContainText(/(?:^|\D)0 von 500/)
  await enter('5241,66')
  await expect(fixed).toContainText(/(?:^|\D)297 von 500/)
  const runs = await counted()
  expect(runs?.match(/60:5241\.67\|/g)).toHaveLength(5)
  expect(runs?.match(/60:5241\.66\|/g)).toHaveLength(5)
  await reset.tap()
  await ready()
  await expect(fixed).toContainText(/(?:^|\D)297 von 500/)
  expect(await counted()).toBe(runs)
  await enter('5241,67')
  await expect(fixed).toContainText(/(?:^|\D)0 von 500/)
  expect(await counted()).toBe(runs)
  await enter('5241,66')
  await expect(fixed).toContainText(/(?:^|\D)297 von 500/)
  expect(await counted()).toBe(runs)
  await reset.tap()
  await ready()
  expect(await readPersistedState(page)).toEqual(original)
  await page.getByTestId('editor-retirementAge-increase').tap()
  await expect(active).toContainText('28 von 500', { timeout: 60000 })
  await ready()
  expect(await counted()).toContain('61:')
  await expect(input).toHaveValue('5.241,67')
  await enter('5241,67')
  expect((await counted())?.match(/61:5241\.67\|/g)).toHaveLength(5)
  await expect(fixed).toContainText(/(?:^|\D)0 von 500/)
})

test('retain the exact plan amount across many tests and release older alternatives', async ({
  page,
}) => {
  test.slow()
  const { input, enter, fixed, ready, reset } = await budget(page, 'en', 390, 844)
  const counted = await recordRuns(page)
  for (const amount of ['4200.75', '4000', '3800', '3600']) await enter(amount)
  const runs = await counted()
  expect(runs?.match(/60:4200\.75\|/g)).toHaveLength(5)
  await reset.tap()
  await ready()
  await expect(input).toHaveValue('5,241.67')
  await expect(fixed).toContainText(/(?:^|\D)297 of 500/)
  await enter('3800')
  await enter('3600')
  expect(await counted()).toBe(runs)
  await enter('4200.75')
  expect((await counted())?.match(/60:4200\.75\|/g)).toHaveLength(10)
  await reset.tap()
  await ready()
  await expect(fixed).toContainText(/(?:^|\D)297 of 500/)
})
