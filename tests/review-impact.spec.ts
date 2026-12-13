import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  holdRun,
  nudgeLever,
  openPanel,
  readPersistedState,
  test,
} from './helpers/workspace'

function review(page: Page) {
  const dialog = page.getByTestId('draft-review')
  const box = (field: string) =>
    dialog.locator(`[data-review="field:${field}"]`).getByRole('checkbox')
  return {
    open: () => page.getByTestId('bar-dirty').click(),
    dialog,
    age: box('retirementAge'),
    end: box('endAge'),
    all: dialog.getByTestId('review-all'),
    restore: dialog.getByTestId('review-restore'),
    saved: dialog.getByTestId('review-saved'),
    draft: dialog.getByTestId('review-draft'),
    after: dialog.getByTestId('review-after'),
  }
}

async function currentFigures(page: Page) {
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
  return {
    rate: await page.getByTestId('success-pill').getAttribute('data-value'),
    end: await page.getByTestId('end-assets').getAttribute('data-value'),
  }
}

async function editEnd(page: Page, age = '96') {
  const end = page.locator('#editor-endAge')
  await end.fill(age)
  await end.blur()
}

test('a partial take-back predicts both final figures without changing the draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const ui = review(page)
  const saved = await currentFigures(page)
  await nudgeLever(page)
  const ageOnly = await currentFigures(page)
  await editEnd(page)
  const draft = await currentFigures(page)
  const snapshot = await readPersistedState(page)
  await ui.open()
  await expect(ui.saved).toHaveAttribute('data-end', saved.end!)
  await expect(ui.saved).toContainText('90')
  await expect(ui.draft).toHaveAttribute('data-end', draft.end!)
  await expect(ui.draft).toContainText('96')
  await expect(ui.after).not.toHaveAttribute('data-end')
  await ui.end.check()
  await expect(ui.after).toHaveAttribute('data-end', ageOnly.end!)
  await expect(ui.after).toHaveAttribute('data-rate', ageOnly.rate!)
  await expect(ui.after).toContainText('90')
  await ui.all.click()
  await expect(ui.after).toHaveAttribute('data-end', saved.end!)
  await ui.end.uncheck()
  await expect(ui.after).toHaveAttribute('data-end', /\d+/)
  await expect(ui.after).toContainText('96')
  const predicted = {
    rate: await ui.after.getAttribute('data-rate'),
    end: await ui.after.getAttribute('data-end'),
  }
  expect(predicted.end).not.toBe(draft.end)
  expect(predicted.end).not.toBe(saved.end)
  expect(await readPersistedState(page)).toEqual(snapshot)
  await ui.restore.click()
  expect(await currentFigures(page)).toEqual(predicted)
  await page.getByTestId('review-restored-toast-undo').click()
  expect(await currentFigures(page)).toEqual(draft)
  await expectNoHorizontalOverflow(page)
})

test('preview respects today’s euros and includes the end age in narrow German layouts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const ui = review(page)
  const nominal = await currentFigures(page)
  await page.getByTestId('display-toggle').getByRole('radio').nth(1).click()
  const real = await currentFigures(page)
  expect(real.end).not.toBe(nominal.end)
  await nudgeLever(page)
  await editEnd(page)
  await ui.open()
  const outcome = ui.dialog.getByRole('table')
  await expect(outcome).toContainText('Heutige €')
  await expect(ui.saved).toHaveAttribute('data-end', real.end!)
  await ui.all.check()
  await expect(ui.after).toHaveAttribute('data-end', real.end!)
  await expect(ui.after).toContainText(
    new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 0,
    }).format(Number(real.end))
  )
  // No split digits, hyphenated row labels or truncated amounts.
  expect(
    await outcome.locator('th,td').evaluateAll((cells) =>
      cells
        .filter((cell) => {
          const range = document.createRange()
          range.selectNodeContents(cell)
          return range.getClientRects().length > 1 || cell.scrollWidth > cell.clientWidth + 1
        })
        .map((cell) => cell.textContent)
    )
  ).toEqual([])
  await expect(ui.after).toBeInViewport({ ratio: 1 })
  await expect(ui.restore).toBeInViewport({ ratio: 1 })
  expect(await ui.dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  expect((await readPersistedState(page))?.draft).toMatchObject({ retirementAge: 61, endAge: 96 })
})

test('incompatible dates and a cleared selection never show a previous projection', async ({
  page,
}) => {
  await gotoWorkspace(page)
  const ui = review(page)
  await nudgeLever(page)
  const today = page.locator('#editor-currentAge')
  await today.fill('60')
  await today.blur()
  await ui.open()
  await ui.all.check()
  await expect(ui.after).toHaveAttribute('data-end', /\d+/)
  await ui.dialog.locator('[data-review="field:currentAge"]').getByRole('checkbox').uncheck()
  await expect(ui.dialog.getByRole('alert')).toBeVisible()
  await expect(ui.after).not.toHaveAttribute('data-end')
  await expect(ui.after).not.toHaveAttribute('data-rate')
  await expect(ui.restore).toBeDisabled()
  await ui.age.uncheck()
  await expect(ui.after).not.toHaveAttribute('data-end')
  await expect(ui.dialog.getByRole('alert')).toHaveCount(0)
  await expect(ui.restore).toBeDisabled()
})

test('a late preview cannot replace the next selection, and does not block taking changes back', async ({
  page,
}) => {
  await gotoWorkspace(page)
  const ui = review(page)
  const saved = await currentFigures(page)
  await nudgeLever(page)
  await editEnd(page)
  await currentFigures(page)
  const run = await holdRun(page, 60)
  await ui.open()
  await ui.age.check()
  await run.held()
  await expect(ui.after).toHaveAttribute('aria-busy', 'true')
  await expect(ui.after).not.toHaveAttribute('data-rate')
  await expect(ui.restore).toBeEnabled()
  await ui.all.click()
  await expect(ui.after).toHaveAttribute('data-end', saved.end!)
  await expect(ui.after).not.toHaveAttribute('aria-busy', 'true')
  await ui.age.uncheck()
  await run.release()
  await expect(ui.after).toHaveAttribute('data-end', /\d+/)
  await expect(ui.after).toContainText('90')
  const predicted = await ui.after.getAttribute('data-end')
  expect(predicted).not.toBe(saved.end)
  await ui.restore.click()
  expect((await currentFigures(page)).end).toEqual(predicted)
})

test('a failed partial projection can be retried without losing the selection or editing the plan', async ({
  page,
}) => {
  await gotoWorkspace(page)
  const ui = review(page)
  await nudgeLever(page)
  await editEnd(page)
  await currentFigures(page)
  await ui.open()
  const draft = await readPersistedState(page)
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = new Proxy(send, {
      apply(target, worker, [message, ...rest]) {
        if (message?.params?.retirementAge === 60 && message.params.endAge === 96) {
          Worker.prototype.postMessage = send
          throw new Error('Preview unavailable')
        }
        return Reflect.apply(target, worker, [message, ...rest])
      },
    })
  })
  await ui.age.check()
  const retry = ui.after.getByRole('button', { name: 'Retry preview' })
  await expect(retry).toBeVisible()
  await expect(ui.restore).toBeEnabled()
  await expect(ui.after).not.toHaveAttribute('data-rate')
  await retry.press('Enter')
  await expect(ui.after).toHaveAttribute('data-end', /\d+/)
  await expect(ui.age).toBeChecked()
  await expect(ui.end).not.toBeChecked()
  await expect(ui.after).toBeFocused()
  expect(await readPersistedState(page)).toEqual(draft)
})

test('taking back a date projects the full historical run with the plan’s market settings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const ui = review(page)
  await nudgeLever(page)
  await openPanel(page, 'market')
  await page.getByTestId('market-model-historical').click()
  await expect(page.getByTestId('market-model-historical-notice')).toContainText('125 start years')
  await currentFigures(page)
  await ui.open()
  await ui.age.check()
  await expect(ui.after).toHaveAttribute('data-end', /\d+/)
  const projected = {
    rate: await ui.after.getAttribute('data-rate'),
    end: await ui.after.getAttribute('data-end'),
  }
  await ui.restore.click()
  expect(await currentFigures(page)).toEqual(projected)
  expect((await readPersistedState(page))?.working).toMatchObject({
    retirementAge: 60,
    marketModel: 'historical',
  })
})

test('the review keeps selections, their impact and both actions together on a landscape phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  const ui = review(page)
  await nudgeLever(page)
  await editEnd(page)
  await ui.open()
  await ui.age.check()
  await expect(ui.after).toHaveAttribute('data-end', /\d+/)
  await expect(ui.age).toBeInViewport({ ratio: 1 })
  await expect(ui.after).toBeInViewport({ ratio: 1 })
  await expect(ui.restore).toBeInViewport({ ratio: 1 })
  await expect(ui.dialog.getByRole('button', { name: 'Schließen', exact: true })).toBeInViewport({
    ratio: 1,
  })
  const expected = await ui.after.getAttribute('data-end')
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(ui.age).toBeChecked()
  await expect(ui.after).toHaveAttribute('data-end', expected!)
  await expect(ui.after).toBeInViewport({ ratio: 1 })
  await expect(ui.restore).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
  await page.keyboard.press('Escape')
  expect((await readPersistedState(page))?.draft).toMatchObject({ retirementAge: 61, endAge: 96 })
})

test('selecting a partially visible change in landscape reveals its full saved and draft values', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/en/simulation')
  const ui = review(page)
  await nudgeLever(page)
  await editEnd(page)
  await openPanel(page, 'savings')
  for (const [key, value] of [
    ['currentAssets', '650000'],
    ['annualSavings', '30000'],
  ]) {
    const field = page.locator('#editor-' + key)
    await field.fill(value)
    await field.blur()
  }
  await ui.open()
  const last = ui.dialog.locator('[data-review]').last()
  const selected = last.getByRole('checkbox')
  // Leave the checkbox fully in view with the two values below the fold.
  await selected.evaluate((e) => {
    const scroller = e.closest('.review-scroll')!
    scroller.scrollTop +=
      e.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom + 3
  })
  await expect(selected).toBeInViewport({ ratio: 1 })
  await expect(last).not.toBeInViewport({ ratio: 0.99 })
  await selected.press('Space')
  await expect(selected).toBeChecked()
  await expect(last).toBeInViewport({ ratio: 0.99 })
  await expect(selected).toBeFocused()
  await expect(ui.restore).toBeInViewport({ ratio: 1 })
})
