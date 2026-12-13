import type { Locator, Page } from '@playwright/test'
import { expect, expectNoHorizontalOverflow, readPersistedState, test } from './helpers/workspace'
import { setup } from './helpers/setup'

test.use({ hasTouch: true })

function controls(page: Page) {
  const size = page.getByTestId('setup-preview-size')
  const options = size.getByRole('radio')
  return {
    size,
    sample: options.first(),
    all: options.last(),
    end: page.getByTestId('wizard-live-median'),
    paths: page.locator('#simulationRuns-input'),
    note: page.getByTestId('setup-run-count'),
  }
}

async function calculated(panel: Locator, count: number) {
  await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 30000 })
  await expect(panel).toHaveAttribute('data-calculated-runs', String(count))
  await expect(panel).toHaveAttribute('data-success-rate', /\d/)
}

// Pause the expensive request so that the sample, a failure and an
// out-of-order answer are deterministic, even on a fast worker.
async function interceptFull(page: Page, fail = false) {
  const state = await page.evaluateHandle((fail) => {
    const original = Worker.prototype.postMessage
    const handle: { resume?: () => Promise<void> } = {}
    Worker.prototype.postMessage = new Proxy(original, {
      apply(target, worker, [message, ...rest]) {
        if (message?.params?.simulationRuns === 500) {
          Worker.prototype.postMessage = original
          if (fail) throw new Error('Requested preview interrupted')
          handle.resume = () =>
            new Promise<void>((resolve) => {
              const completed = (event: MessageEvent) => {
                if (event.data?.id !== message.id) return
                worker.removeEventListener('message', completed)
                resolve()
              }
              worker.addEventListener('message', completed)
              Reflect.apply(target, worker, [message, ...rest])
            })
          return
        }
        return Reflect.apply(target, worker, [message, ...rest])
      },
    })
    return handle
  }, fail)
  return {
    async held() {
      await expect.poll(() => state.evaluate((s) => Boolean(s.resume))).toBe(true)
    },
    async release() {
      await state.evaluate((s) => s.resume?.())
      await state.dispose()
    },
  }
}

test('the full setup preview matches the plan with no extra edit and keeps the selected year', async ({
  page,
}) => {
  test.slow()
  const { preview, overview } = await setup(page, 'de', 1194, 834)
  const before = await readPersistedState(page)
  const { sample, all, end } = controls(page)
  await expect(sample).toBeChecked()
  await calculated(preview, 300)
  await expect(all).toHaveAccessibleName('Alle 500')
  const chart = preview.getByRole('slider')
  await chart.press('ArrowRight')
  const quickEnd = await end.getAttribute('data-value')
  const quickRate = await preview.getAttribute('data-success-rate')
  const pending = await interceptFull(page)
  await sample.press('ArrowRight')
  await expect(all).toBeFocused()
  await pending.held()
  await expect(preview).toHaveAttribute('aria-busy', 'true')
  await expect(preview).toContainText('Berechne')
  await expect(preview).toHaveAttribute('data-calculated-runs', '300')
  await expect(end).toHaveAttribute('data-value', quickEnd!)
  await pending.release()
  await calculated(preview, 500)
  await expect(all).toBeChecked()
  await expect(chart).toHaveAttribute('aria-valuenow', '61')
  await expect(end).not.toHaveAttribute('data-value', quickEnd!)
  await expect(preview).not.toHaveAttribute('data-success-rate', quickRate!)
  expect(await readPersistedState(page)).toEqual(before)
  const rate = await preview.getAttribute('data-success-rate')
  const amount = await end.getAttribute('data-value')
  await overview.tap()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', rate!, {
    timeout: 30000,
  })
  await expect(page.getByTestId('end-assets')).toHaveAttribute('data-value', amount!)
})

test('changing the path count returns to a quick preview, smaller plans already use every path', async ({
  page,
}) => {
  const { preview, steps } = await setup(page, 'en', 320, 740)
  const { sample, all, paths, note, size } = controls(page)
  await expect(all).toBeVisible()
  for (const control of [all, sample]) {
    const box = (await control.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
  }
  await all.tap()
  await calculated(preview, 500)
  await page.getByTestId('retirementAge-increase').tap()
  await calculated(preview, 500)
  await steps.last().tap()
  await expect(all).toBeChecked()
  await expect(note).toContainText('500')
  await expect(note).not.toContainText('300')
  await paths.fill('10,000')
  await paths.blur()
  await expect(sample).toBeChecked()
  await expect(all).toHaveAccessibleName('All 10,000')
  await calculated(preview, 300)
  await expect(paths).toHaveAccessibleDescription(/300.*10,000/)
  await expectNoHorizontalOverflow(page)
  await paths.fill('123')
  await paths.blur()
  await calculated(preview, 123)
  await expect(preview).toContainText('123 paths')
  await expect(size).toHaveCount(0)
  await expect(note).not.toContainText('300')
  expect((await readPersistedState(page))?.draft?.simulationRuns).toBe(123)
})

test('returning to the sample ignores a late full result and leaves the chosen plan size intact', async ({
  page,
}) => {
  test.slow()
  const { preview, steps } = await setup(page, 'en', 390, 844)
  const { sample, all, end, paths, note } = controls(page)
  await steps.last().tap()
  await expect(sample).toBeChecked()
  const before = await readPersistedState(page)
  const amount = await end.getAttribute('data-value')
  const full = await interceptFull(page)
  await all.tap()
  await full.held()
  await expect(preview).toHaveAttribute('aria-busy', 'true')
  await sample.tap()
  await calculated(preview, 300)
  await full.release()
  await calculated(preview, 300)
  await expect(sample).toBeChecked()
  await expect(end).toHaveAttribute('data-value', amount!)
  await expect(paths).toHaveValue('500')
  await expect(note).toContainText(/300.*500/)
  expect(await readPersistedState(page)).toEqual(before)
})

test('a failed full preview can be retried without dropping to a smaller count', async ({
  page,
}) => {
  const { preview } = await setup(page, 'de', 568, 320)
  const { sample, all, end } = controls(page)
  await expect(sample).toBeChecked()
  await interceptFull(page, true)
  await all.tap()
  const retry = preview.getByRole('button', { name: 'Erneut versuchen' })
  await expect(retry).toBeVisible()
  await expect(all).toBeChecked()
  await expect(end).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  await retry.tap()
  await calculated(preview, 500)
  await expect(all).toBeChecked()
  await expect(retry).toHaveCount(0)
  await expect(end).toHaveAttribute('data-value', /\d/)
})

test('the 10,000 path choice and help stay beside the preview while a narrow screen recalculates', async ({
  page,
}) => {
  test.slow()
  const { preview, steps } = await setup(page, 'de', 320, 740)
  const { paths, all, sample } = controls(page)
  await steps.last().tap()
  await paths.fill('10.000')
  await paths.blur()
  await expect(all).toHaveAccessibleName('Alle 10.000')
  await calculated(preview, 300)
  const header = preview.locator('.setup-live-head')
  const geometry = () =>
    header.evaluate((el) => ({
      width: el.clientWidth,
      height: el.clientHeight,
      overflow: el.scrollWidth - el.clientWidth,
      action: el.querySelector('[aria-checked=true]')?.parentElement?.getBoundingClientRect().left,
      help: el.querySelector('[data-slot=info-tip]')?.getBoundingClientRect().top,
    }))
  const initial = await geometry()
  expect(initial.overflow).toBeLessThanOrEqual(1)
  expect(initial.height).toBeLessThanOrEqual(46)
  await all.tap()
  await expect(all).toBeChecked()
  await calculated(preview, 10000)
  expect(await geometry()).toEqual(initial)
  await sample.tap()
  await calculated(preview, 300)
  // Like the other exact-entry fields, the numeric input does not group digits.
  await expect(paths).toHaveValue('10000')
  expect((await readPersistedState(page))?.draft?.simulationRuns).toBe(10000)
  await expectNoHorizontalOverflow(page)
})

test('the preview scrolls behind the setup actions in landscape and Finish stays tappable throughout', async ({
  page,
}) => {
  const { steps, preview } = await setup(page, 'en', 568, 320)
  const actions = page.locator('.theme-wizard-actions')
  const finish = actions.getByRole('button').last()
  const check = async () => {
    await expect(finish).toBeInViewport({ ratio: 1 })
    await expect
      .poll(
        () =>
          actions.evaluate((el) => {
            const covered: string[] = []
            for (const button of el.querySelectorAll<HTMLButtonElement>('button:enabled')) {
              const r = button.getBoundingClientRect()
              for (const x of [r.left + 2, r.right - 2, r.left + r.width / 2]) {
                for (const y of [r.top + 2, r.bottom - 2, r.top + r.height / 2]) {
                  if (!button.contains(document.elementFromPoint(x, y)))
                    covered.push(button.innerText)
                }
              }
            }
            return covered
          }),
        { timeout: 3000 }
      )
      .toEqual([])
  }
  await expect(preview).toBeInViewport({ ratio: 1 })
  const bounds = await preview.boundingBox()
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual((await actions.boundingBox())!.y)
  await check()
  await steps.last().tap()
  await expect(steps.last()).toHaveAttribute('aria-current', 'step')
  // At this height part of the preview passes behind the pinned actions.
  await page.setViewportSize({ width: 480, height: 300 })
  await preview.evaluate((el) =>
    window.scrollTo({
      top: el.getBoundingClientRect().bottom + scrollY - innerHeight + 15,
      behavior: 'instant',
    })
  )
  await check()
  await finish.tap()
  await expect(page.getByTestId('wizard-finish-dialog')).toBeVisible()
})

test('changing steps on a short phone brings the next heading and field above the controls', async ({
  page,
}) => {
  const { steps } = await setup(page, 'de', 568, 320)
  const heading = page.locator('#setup-step-heading')
  const footer = page.locator('.theme-wizard-actions')
  const front = async () => {
    await expect(heading).toBeFocused()
    const first = page.locator('#setup-fields input:visible').first()
    await expect(heading).toBeInViewport({ ratio: 1 })
    await expect(first).toBeInViewport({ ratio: 1 })
    const bar = (await footer.boundingBox())!.y
    const input = (await first.boundingBox())!
    expect(input.y + input.height).toBeLessThanOrEqual(bar)
  }
  await page.locator('.setup-show-chart').tap()
  await expect(page.getByTestId('wizard-assets-chart')).toBeVisible()
  await steps.nth(1).tap()
  await front()
  await footer.getByRole('button').first().tap()
  await front()
  await steps.first().tap()
  await front()
})
