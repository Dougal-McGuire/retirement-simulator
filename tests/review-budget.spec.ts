import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  nudgeLever,
  waitForResults,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function draft(page: Page) {
  await nudgeLever(page)
  const end = page.locator('#editor-endAge')
  await end.fill('96')
  await end.blur()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', '83')
  await page.getByTestId('bar-dirty').tap()
  const review = page.getByTestId('draft-review')
  const after = review.getByTestId('review-after')
  const view = review.getByTestId('review-measures')
  const choose = (field: string) =>
    review.locator(`[data-review="field:${field}"]`).getByRole('checkbox')
  const age = choose('retirementAge'),
    limit = choose('endAge')
  const held = review.getByTestId('review-covered')
  const restore = review.getByTestId('review-restore')
  await expect(review).toBeVisible()
  return { review, after, view, age, limit, held, restore }
}

test('the review uses each projection for the saved, draft and restored budget before confirming', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  const { review, after, view, age, limit, held, restore } = await draft(page)
  const before = await readPersistedState(page)
  await expect(view).toHaveCount(0)
  await expect(review.getByRole('columnheader', { name: 'Monthly budget today' })).toBeVisible()
  await expect(review.getByRole('columnheader', { name: 'Met every year' })).toBeVisible()
  await age.check()
  await expect(held).toHaveText(['3.8%', '4.8%', '3.2%'])
  await expect(after).toHaveAttribute('data-rate', '79.8')
  await expect(held.last()).toHaveAccessibleName(/3.2%.*16 of 500/)
  await expect(review.getByTestId('review-target')).toHaveText([
    '€5,241.67',
    '€5,241.67',
    '€5,241.67',
  ])
  await limit.check()
  await expect(held.last()).toHaveAccessibleName(/3.8%.*19 of 500/)
  await age.uncheck()
  await expect(after).toHaveAttribute('data-rate', '92.6')
  await expect(held.last()).toHaveAccessibleName(/5.6%.*28 of 500/)
  await limit.uncheck()
  await expect(after.getByTestId('review-covered')).toHaveCount(0)
  await expect(restore).toBeDisabled()
  expect(await readPersistedState(page)).toEqual(before)
  await age.check()
  await expect(held.last()).toHaveAccessibleName(/3.2%.*16 of 500/)
  await restore.tap()
  await expect(review).toHaveCount(0)
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', '79.8')
  await expect(page.getByTestId('result-budget')).toContainText('3.2%')
})

test('the same partial choice keeps the actions visible in both orientations', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 568, height: 320 })
  await gotoWorkspace(page, '/de/simulation')
  const { review, after, view, age, limit, restore, held } = await draft(page)
  await age.check()
  await expect(after).toHaveAttribute('data-rate', '79.8')
  const before = await readPersistedState(page)
  const radios = view.getByRole('radio')
  await expect(radios).toHaveCount(2)
  await radios.first().press('ArrowRight')
  await expect(radios.last()).toBeFocused()
  await expect(held).toHaveText(['3,8 %', '4,8 %', '3,2 %'])
  await expect(after.getByTestId('review-target')).toHaveText('5.241,67 €')
  await expect(review.getByRole('table')).toContainText('Heutige €')
  for (const size of [
    { width: 568, height: 320 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(size)
    await expect(held.last()).toBeInViewport({ ratio: 1 })
    await expect(restore).toBeInViewport({ ratio: 1 })
    await expect(age).toBeChecked()
    await expect(limit).not.toBeChecked()
    await expectNoHorizontalOverflow(page)
  }
  // The narrowest full table must fit the German headings on one line.
  await page.setViewportSize({ width: 676, height: 740 })
  await expect(view).toHaveCount(0)
  await expect(review.getByRole('columnheader')).toHaveCount(6)
  await page.evaluate(() => document.fonts.ready)
  expect(
    await review.getByRole('columnheader').evaluateAll((cells) =>
      cells
        .filter((cell) => {
          const range = document.createRange()
          range.selectNodeContents(cell)
          return (
            range.getBoundingClientRect().height >
              parseFloat(getComputedStyle(cell).lineHeight) + 1 ||
            cell.scrollWidth > cell.clientWidth + 1
          )
        })
        .map((cell) => cell.textContent)
    )
  ).toEqual([])
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(radios.last()).toHaveAttribute('aria-checked', 'true')
  await expect(held.last()).toHaveText('3,2 %')
  await radios.first().tap()
  await expect(after.getByTestId('review-covered')).toHaveCount(0)
  await expect(after).toContainText('79,8 %')
  await expect(review.getByRole('table')).toContainText('Nominale €')
  await page.keyboard.press('Escape')
  expect(await readPersistedState(page)).toEqual(before)
})

test('the saved and draft counts use a personal minimum in today’s euros', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const payload = JSON.parse(localStorage.getItem(key)!)
    for (const params of [payload.state.params, payload.state.plans[0].params])
      params.lifestyleFloorMonthlyReal = 2500
    localStorage.setItem(key, JSON.stringify(payload))
  })
  await page.reload()
  await waitForResults(page)
  await nudgeLever(page)
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', '92.6')
  await page.getByTestId('bar-dirty').tap()
  const review = page.getByTestId('draft-review')
  await review.locator('[data-review="field:retirementAge"]').getByRole('checkbox').check()
  await expect(review.getByTestId('review-target')).toHaveText(['€2,500', '€2,500', '€2,500'])
  await expect(review.getByTestId('review-covered')).toHaveText(['89.4%', '93.2%', '89.4%'])
  await expect(
    review.getByTestId('review-after').getByTestId('review-covered')
  ).toHaveAccessibleName(/447 of 500/)
  await expectNoHorizontalOverflow(page)
})
