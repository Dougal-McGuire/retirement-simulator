import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  groupHeader,
  test,
} from './helpers/workspace'

test('the first edit keeps the retirement slider under the finger and can be reversed in one year steps', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation')
  await page.getByTestId('mode-edit').click()
  expect(
    await page
      .locator('#editor-currentAge')
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  ).toBeGreaterThanOrEqual(16)
  const slider = page.locator('#editor-retirementAge [role=slider]')
  await expect(slider).toBeInViewport({ ratio: 1 })
  const top = (await slider.boundingBox())!.y
  await slider.press('ArrowRight')
  await expect(page.getByTestId('success-delta')).toBeVisible()
  expect((await slider.boundingBox())!.y).toBeCloseTo(top, 0)
  await page.getByTestId('editor-retirementAge-decrease').click()
  await expect(slider).toHaveAttribute('aria-valuenow', '60')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(slider).toHaveAttribute('aria-valuenow', '61')
  await slider.press('End')
  await expect(page.getByTestId('editor-retirementAge-increase')).toBeDisabled()
  await slider.press('Home')
  await expect(page.getByTestId('editor-retirementAge-decrease')).toBeDisabled()
  await expectNoHorizontalOverflow(page)
})

test('the phone shows which figures are which and signals that the plan uses example data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/de/simulation')
  const dock = page.getByTestId('result-dock')
  for (const name of ['Erfolgsquote', 'Endvermögen']) {
    const label = dock.getByText(name, { exact: true })
    await expect(label).toBeInViewport()
    expect((await label.boundingBox())!.width).toBeGreaterThan(50)
  }
  await expect(dock.getByRole('link', { name: /Beispiel/ })).toHaveAttribute('href', '/de/setup')
  await page.getByTestId('mode-edit').click()
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(dock.getByRole('link', { name: /Beispiel/ })).toHaveCount(0)
  await expect(page.getByTestId('success-delta')).toBeInViewport()
  const marker = (await page.getByTestId('bar-dirty').boundingBox())!
  const discard = (await page.getByTestId('command-discard').boundingBox())!
  const save = (await page.getByTestId('command-save').boundingBox())!
  expect(discard.x - marker.x - marker.width).toBeGreaterThanOrEqual(4)
  expect(save.x - discard.x - discard.width).toBeGreaterThanOrEqual(4)
  await expect(page.getByTestId('command-save-more')).toBeInViewport({ ratio: 1 })
  await expectNoHorizontalOverflow(page)
})

test('the inputs menu jumps directly between groups without losing the displayed result', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/en/simulation')
  const menu = page.getByTestId('group-jump')
  await expect(menu).toBeVisible()
  await menu.click()
  await page.getByTestId('jump-market').click()
  await expect(groupHeader(page, 'market')).toBeFocused()
  await expect(groupHeader(page, 'market')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('success-pill')).toBeInViewport({ ratio: 1 })
  await expect(menu).toBeInViewport({ ratio: 1 })
  await expect(menu).toBeVisible()
  await menu.click()
  await page.getByTestId('jump-person').click()
  await expect(groupHeader(page, 'person')).toBeFocused()
  await expect(page.locator('#editor-currentAge')).toBeInViewport()
  await expect(page.getByTestId('command-save')).toHaveCount(0)
})

test('example data is labelled once even with tablet inputs folded', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 })
  await gotoWorkspace(page, '/de/simulation')
  const setup = page.getByRole('link', { name: /Beispiel.*Eigene Daten/ })
  const toggle = page.getByTestId('edit-panel-toggle')
  const dock = page.getByTestId('result-dock')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(setup).toHaveCount(1)
  await expect(setup).toBeInViewport({ ratio: 1 })
  await expect(setup).toHaveAttribute('href', '/de/setup')
  const miniWidth = (await dock.getByTestId('dock-chart').boundingBox())!.width
  await toggle.click()
  await expect(setup).toHaveCount(1)
  await expect(page.getByTestId('pristine-setup-link')).toBeInViewport()
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(setup).toHaveCount(0)
  await expect(dock.getByTestId('success-delta')).toBeVisible()
  expect((await dock.getByTestId('dock-chart').boundingBox())!.width).toBeCloseTo(miniWidth, 0)
  await expectNoHorizontalOverflow(page)
})
