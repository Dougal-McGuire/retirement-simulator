import type { Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  test,
} from './helpers/workspace'

const pension = 'pension-statutory'
const editor = (page: Page) => page.getByTestId('plan-editor-personal')
const marker = (page: Page) => page.getByTestId('fan-chart').locator('[data-marker=pension]')

async function pensionTaxPreview(page: Page) {
  await openPanel(page, 'market')
  const tax = page.getByTestId('tax-block')
  await tax.locator(':scope > summary').click()
  await tax.locator('details > summary').click()
  return page.getByTestId('pension-net-readout')
}

async function changeStart(page: Page, start: string) {
  await openPanel(page, 'flows')
  await page.getByTestId(`cashflow-row-${pension}`).locator('[data-row-action=edit]').click()
  await page.locator(`#cashflow-start-${pension}`).fill(start)
  await page.getByTestId(`cashflow-save-${pension}`).click()
}

test('the first and last retirement budgets count in both the editor and setup', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'person')
  const panel = editor(page)
  await expect(panel).toContainText('31 Jahre')
  await expect(panel).toContainText('60–90')
  await expect(panel).toContainText('55–59')
  await expect(panel).toContainText('60–66')
  await page.getByTestId('editor-retirementAge-increase').click()
  await expect(panel).toContainText('30 Jahre')
  await expect(panel).toContainText('61–90')
  await expect(panel).toContainText('61–66')
  await expectNoHorizontalOverflow(page)
  await page.goto('/de/setup')
  const timing = page.getByTestId('wizard-timeline-chip')
  await expect(timing).toContainText('30 Jahre')
  await expect(timing).toContainText('61–90')
  await page.locator('#endAge').fill('96')
  await page.locator('#endAge').blur()
  await expect(timing).toContainText('36 Jahre')
  await expect(timing).toContainText('61–96')
  await expectNoHorizontalOverflow(page)
})

test('moving an item start updates the pension marker, gap, monthly input and age menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await changeStart(page, '70')
  await expect(marker(page)).toHaveText('Pension from 70')
  const stats = page.getByTestId('plan-editor-expenses').locator('.ws-stats')
  await expect(stats).toContainText('Pensions at 70')
  await expect(stats).toContainText('€5,000')
  const chart = page.getByTestId('fan-chart')
  const picker = chart.getByRole('combobox', { name: 'Age on chart' })
  await expect(picker.locator('option[value="70"]')).toContainText('Pension')
  await picker.selectOption('70')
  await expect(chart.getByRole('slider')).toHaveAttribute('aria-valuenow', '70')
  await openPanel(page, 'person')
  await expect(editor(page)).toContainText('10 years')
  await expect(editor(page)).toContainText('60–69')
  await expect(editor(page)).toContainText('70 instead of 67')
  await page.locator('#editor-legalRetirementAge').fill('68')
  await page.locator('#editor-legalRetirementAge').blur()
  await expect(editor(page)).toContainText('60–69')
  await expect(editor(page)).toContainText('70 instead of 68')
  await expect(marker(page)).toHaveText('Pension from 70')
  await page.getByTestId('timing-pension-item').click()
  await expect(page.locator(`#cashflow-start-${pension}`)).toBeFocused()
  await expect(page.locator(`#cashflow-start-${pension}`)).toHaveValue('70')
  await expectNoHorizontalOverflow(page)
})

test('the chart distinguishes clicking a saved label from dragging across it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  await page.getByTestId('editor-retirementAge-increase').click()
  const plot = page.getByTestId('fan-chart').getByRole('slider')
  const label = plot.locator('[data-marker=saved]')
  await expect(label).toContainText('60')
  await label.click()
  await expect(plot).toHaveAttribute('aria-valuenow', '60')
  const box = (await plot.boundingBox())!
  const start = (await label.boundingBox())!
  expect(start.height).toBeGreaterThanOrEqual(24)
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + (box.width * 25) / 35, start.y + start.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(plot).toHaveAttribute('aria-valuenow', '80')
  await plot.press('ArrowRight')
  await expect(plot).toHaveAttribute('aria-valuenow', '81')
})

test('a switched-off pension leaves no promised payment date, even after reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'flows')
  await page.getByTestId(`cashflow-switch-${pension}`).click()
  await expect(marker(page)).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', /\d/)
  await expect(marker(page)).toHaveCount(0)
  await openPanel(page, 'person')
  await expect(editor(page)).toContainText('Ausgeschaltet')
  await expect(editor(page)).not.toContainText('7 Jahre')
  await expect(await pensionTaxPreview(page)).toContainText('Keine aktive Rente')
  await page.goto('/de/setup')
  await expect(page.getByTestId('wizard-timeline-chip')).toContainText('Ausgeschaltet')
})

test('the tax preview uses the same pension age and gross amount as the item', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await changeStart(page, '70')
  const preview = await pensionTaxPreview(page)
  await expect(preview).toContainText('At 70')
  await expect(preview).toContainText('€5,000 gross')
  await expect(preview).not.toContainText('→ €0')
  await expectNoHorizontalOverflow(page)
})

test('the gap stops at the last budget and vanishes if the pension is already running', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  const end = page.locator('#editor-endAge')
  await end.fill('65')
  await end.blur()
  const bridge = editor(page).getByTestId('timing-bridge')
  await expect(bridge).toContainText('6 years')
  await expect(bridge).toContainText('60–65')
  await expect(marker(page)).toHaveCount(0)
  await end.fill('90')
  await end.blur()
  await changeStart(page, '59')
  await openPanel(page, 'person')
  await expect(bridge).toContainText('0 years')
  await expect(bridge).toContainText('From 59')
  await expect(marker(page)).toHaveText('Pension from 59')
  await expectNoHorizontalOverflow(page)
})

test('an invalid group of ages cannot leave apparently current totals in the editor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page)
  await openPanel(page, 'person')
  await page.locator('#editor-currentAge').fill('65')
  await page.locator('#editor-currentAge').blur()
  await expect(page.getByTestId('editor-timeline-issues')).toBeVisible()
  await expect(editor(page).getByTestId('plan-timeline')).toHaveAttribute('data-stale', 'true')
  await expect(editor(page).getByTestId('plan-timeline')).not.toContainText('years')
  await page.locator('#editor-currentAge').fill('55')
  await page.locator('#editor-currentAge').blur()
  await expect(editor(page)).toContainText('31 years')
  await expectNoHorizontalOverflow(page)
})

test('a tap on a milestone picks its labelled year even where the label spans several ages', async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await gotoWorkspace(page, '/de/simulation')
    const plot = page.getByTestId('fan-chart').getByRole('slider')
    for (const [name, age] of [
      ['pension', '67'],
      ['retirement', '60'],
    ]) {
      const label = plot.locator(`[data-marker=${name}]`)
      await expect(label).toBeInViewport()
      const box = (await label.boundingBox())!
      await page.touchscreen.tap(box.x + box.width * 0.7, box.y + box.height / 2)
      await expect(plot).toHaveAttribute('aria-valuenow', age)
    }
    await expect(page.getByTestId('command-save')).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
  } finally {
    await page.close()
  }
})

test('setup jumps to the pension start and lets you return to check the revised years', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoWorkspace(page)
  await changeStart(page, '71')
  await page.goto('/en/setup')
  const edit = page.getByTestId('timing-pension-item')
  await edit.click()
  const start = page.locator(`#cashflow-start-${pension}`)
  await expect(start).toBeFocused()
  await expect(start).toBeInViewport({ ratio: 1 })
  await expect(start).toHaveValue('71')
  await start.fill('69')
  await page.getByTestId(`cashflow-save-${pension}`).click()
  const steps = page.getByRole('list', { name: 'Setup steps' }).getByRole('button')
  await steps.first().click()
  await expect(page.getByTestId('timing-bridge')).toContainText('9 years')
  await expect(page.getByTestId('timing-bridge')).toContainText('60–68')
  await steps.nth(2).click()
  await expect(page.locator('#setup-step-heading')).toBeFocused()
  await expect(start).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('jumping to a pension from the timing summary protects another open budget item', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await changeStart(page, '70')
  await page.getByTestId('cashflow-row-food').locator('[data-row-action=edit]').click()
  const amount = page.locator('#cashflow-amount-food')
  await amount.fill('875')
  await openPanel(page, 'person')
  const edit = page.getByTestId('timing-pension-item')
  await edit.click()
  const dialog = page.getByRole('dialog', { name: 'Apply this item?' })
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await expect(amount).toHaveValue('875')
  await edit.click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator(`#cashflow-start-${pension}`)).toBeFocused()
  await expect(page.getByTestId('cashflow-row-food')).toContainText('875')
  await expectNoHorizontalOverflow(page)
})
