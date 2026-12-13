import type { Page } from '@playwright/test'
import {
  duplicateActivePlan,
  enterCompare,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  test,
} from './helpers/workspace'

async function compare(page: Page) {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  const view = await enterCompare(page)
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  const spending = view.getByTestId('compare-spending')
  const plot = view.getByRole('slider', { name: 'Compare assets by age' })
  return { view, spending, plot }
}

test('the comparison connects savings, paid spending and paths without a gap at the same age', async ({
  page,
}) => {
  test.slow()
  const { view, spending, plot } = await compare(page)
  await expect(spending).toBeVisible()
  await expect(spending).toHaveAttribute('data-age', '60')
  const amounts = spending.getByTestId('compare-spending-median')
  await expect(amounts).toHaveCount(2)
  await expect(amounts.first()).toHaveText(await amounts.last().innerText())
  await plot.press('End')
  await expect(spending).toHaveAttribute('data-age', '90')
  const shares = spending.getByTestId('compare-spending-covered')
  await expect(shares).toHaveCount(2)
  await expect(shares.first()).toContainText('455 of 500')
  const nominal = await amounts.first().innerText()
  const currency = page.getByRole('radio', { name: "Today's €" })
  await currency.click()
  await expect(amounts.first()).not.toHaveText(nominal)
  await expect(shares.first()).toContainText('455 of 500')
  await expect(plot).toHaveAttribute('aria-valuenow', '90')
  await spending.getByTestId('compare-spending-help').click()
  await expect(spending).toContainText('1%')
  await expect(spending).toContainText('P10')
  await view.getByTestId('compare-exit').click()
  await expect(page.getByTestId('fan-chart').getByRole('slider')).toHaveAttribute(
    'aria-valuenow',
    '60'
  )
})

test('compare spending only in each plan’s retirement years and jump to both ends of a shared horizon', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 890 })
  await gotoWorkspace(page)
  await duplicateActivePlan(page)
  for (const [id, value] of [
    ['currentAge', '58'],
    ['endAge', '82'],
  ]) {
    const field = page.locator('#editor-' + id)
    await field.fill(value)
    await field.blur()
  }
  const view = await enterCompare(page)
  const spending = view.getByTestId('compare-spending')
  const plot = view.getByRole('slider', { name: 'Compare assets by age' })
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(2, { timeout: 45000 })
  await plot.press('Home')
  await expect(spending).toHaveAttribute('data-age', '55')
  await expect(spending).toContainText('Outside this plan')
  await expect(spending).toContainText('Retires at 60')
  await expect(spending.getByTestId('compare-spending-median')).toHaveCount(0)
  const end = spending.getByTestId('compare-shared-end')
  await end.focus()
  await page.keyboard.press('Enter')
  await expect(plot).toHaveAttribute('aria-valuenow', '82')
  await expect(spending.getByTestId('compare-spending-median')).toHaveCount(2)
  await expect(end).toBeFocused()
  await view.getByTestId('compare-fan-chart').getByTestId('fan-table-toggle').click()
  const row = view.getByTestId('compare-year-table').locator('tr[aria-current="true"] button')
  await expect(row).toHaveText('82')
  await row.press('ArrowDown')
  await expect(spending).toHaveAttribute('data-age', '83')
  await expect(spending.getByTestId('compare-spending-median')).toHaveCount(1)
  await spending.getByTestId('compare-shared-start').click()
  await expect(row).toHaveText('60')
  await expect(spending).toHaveAttribute('data-age', '60')
})

test('three plans fit in order on a small phone while the age controls and definitions are in use', async ({
  page,
}) => {
  test.slow()
  const { view, spending } = await compare(page)
  await view.getByRole('button', { name: /Add plan/ }).click()
  await expect(view.getByTestId('compare-plan-result')).toHaveCount(3, { timeout: 45000 })
  const rows = spending.locator('tbody tr')
  await expect(rows).toHaveCount(3)
  for (const [i, row] of (await rows.all()).entries()) {
    const name = await view
      .getByTestId('compare-plan-result')
      .nth(i)
      .locator('span')
      .first()
      .innerText()
    await expect(row.getByRole('rowheader')).toHaveText(name)
  }
  for (const [width, height] of [
    [320, 680],
    [568, 320],
    [390, 844],
    [768, 1024],
    [1194, 834],
  ]) {
    await page.setViewportSize({ width, height })
    const end = spending.getByTestId('compare-shared-end')
    await end.click()
    await expect(spending).toHaveAttribute('data-age', '90')
    await spending.getByTestId('compare-spending-help').click()
    await expectNoHorizontalOverflow(page)
    await expect
      .poll(() => spending.evaluate((card) => card.scrollWidth - card.clientWidth))
      .toBeLessThanOrEqual(1)
    await spending.getByTestId('compare-shared-start').click()
    await expect(spending).toHaveAttribute('data-age', '60')
  }
})

test('spending stays in place while exploring ages and brings the definitions into view above the phone actions', async ({
  page,
}) => {
  test.slow()
  const { spending, plot } = await compare(page)
  const help = spending.getByTestId('compare-spending-help')
  const guide = spending.locator('#compare-spending-about')
  const amount = spending.getByTestId('compare-spending-median')
  for (const [width, height] of [
    [1194, 834],
    [320, 740],
  ]) {
    await page.setViewportSize({ width, height })
    await plot.press('Home')
    await expect(spending).toHaveAttribute('data-age', '55')
    const before = (await spending.boundingBox())!.height
    await plot.press('End')
    await expect(amount).toHaveCount(2)
    expect.soft(Math.abs((await spending.boundingBox())!.height - before)).toBeLessThan(2)
    // Anchor the help button just above the bottom controls, where the new
    // text would otherwise open behind them.
    await help.evaluate((link) => link.scrollIntoView({ block: 'end', behavior: 'instant' }))
    await help.click()
    await expect(guide).toBeVisible()
    await expect
      .poll(() =>
        guide.evaluate((element) => {
          const bottom = Array.from(document.querySelectorAll<HTMLElement>('[data-bottom-chrome]'))
            .filter((n) => getComputedStyle(n).position === 'fixed' && n.offsetHeight > 0)
            .reduce((y, n) => Math.min(y, n.getBoundingClientRect().top), innerHeight)
          return element.getBoundingClientRect().bottom <= bottom + 1
        })
      )
      .toBe(true)
    await help.focus()
    await help.press('Escape')
    await expect(guide).toBeHidden()
    await expect(help).toBeFocused()
  }
})
