import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openSection,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function compare(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#withdrawal`)
  const id = (name: string) => page.getByTestId(name)
  const table = id('strategy-compare-table')
  const inspector = id('strategy-inspector')
  const currency = id('display-toggle')
  const age = id('strategy-compare-age')
  const amount = id('strategy-monthly-fixedReal')
  const money = inspector.getByTestId('strategy-money')
  const open = async (year?: string) => {
    await id('withdrawal-tab-compare').tap()
    await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
    if (year) await age.selectOption(year)
    await amount.tap()
    await expect(inspector).toBeVisible()
    await expect(money).toBeVisible()
  }
  return { id, open, inspector, currency, age, amount, money }
}

function asInteger(s: string) {
  return Number(s.replace('−', '-').replace(/[^0-9-]/g, ''))
}

test('spending at a selected age in the five rules matches both chart readings, including P10 and P90', async ({
  page,
}) => {
  test.slow()
  const { id, open, money, inspector, currency, age } = await compare(page, 'de', 1194, 834)
  const saved = await readPersistedState(page)
  const picker = id('spending-corridor-chart').getByRole('combobox')
  const read = () =>
    Promise.all(['low', 'median', 'high'].map((k) => id('corridor-' + k).innerText()))
  await picker.selectOption('78')
  await expect(picker).toHaveValue('78')
  const nominal = await read()
  await currency.getByRole('radio').last().tap()
  await expect(id('corridor-median')).not.toHaveText(nominal[1])
  const real = await read()
  await currency.getByRole('radio').first().tap()
  await expect(id('corridor-median')).toHaveText(nominal[1])
  await open('78')
  await expect(money).toHaveAccessibleName(/78/)
  await expect(money.getByRole('columnheader')).toHaveText(['Regel', 'Heute', 'Nominal'])
  await expect(money.getByRole('rowheader')).toHaveText(['Aktiv', 'Alternative', 'Differenz'])
  for (const [index, level] of ['p10', 'median', 'p90'].entries()) {
    await id('strategy-measure-' + level).tap()
    await expect(id('strategy-base-amount')).toHaveText(real[index])
    await expect(id('strategy-base-nominal')).toHaveText(nominal[index])
    const alternative = asInteger(await id('strategy-preview-nominal').innerText())
    const change = asInteger(await id('strategy-change-nominal').innerText())
    expect(change).toBe(alternative - asInteger(nominal[index]))
  }
  const fixed = await id('strategy-preview-nominal').innerText()
  await id('strategy-alternative').selectOption('percentOfPortfolio')
  await expect(id('strategy-preview-nominal')).not.toHaveText(fixed)
  await expect(id('strategy-base-nominal')).toHaveText(nominal[2])
  await id('strategy-alternative').selectOption('lifecycleDynamic')
  await page.setViewportSize({ width: 320, height: 320 })
  await expect(id('strategy-preview-amount')).toBeInViewport({ ratio: 1 })
  await expect(id('strategy-preview-nominal')).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 1194, height: 834 })
  await page.keyboard.press('Escape')
  await expect(inspector).toHaveCount(0)
  await expect(age).toHaveValue('78')
  await expect(currency.getByRole('radio').first()).toBeChecked()
  expect(await readPersistedState(page)).toEqual(saved)
})

test('the retirement average keeps its purchasing power and a first chart tap does not move the age scale', async ({
  page,
}) => {
  test.slow()
  const { id, open, money, amount, age } = await compare(page, 'en', 320, 740)
  await open()
  const nominal = id('strategy-preview-nominal')
  await expect(nominal).toHaveCount(0)
  await expect(money).toContainText(/age/i)
  const plot = id('strategy-difference-plot')
  await expect(plot).toBeInViewport({ ratio: 1 })
  const start = (await plot.boundingBox())!
  await plot.tap({ position: { x: start.width * 0.48, y: start.height * 0.5 } })
  await expect(nominal).toBeVisible()
  const when = await id('strategy-age').inputValue()
  expect(when).not.toBe('average')
  await expect(money).toHaveAccessibleName(new RegExp(when))
  expect(Math.abs((await plot.boundingBox())!.y - start.y)).toBeLessThan(2)
  const picked = await nominal.innerText()
  await plot.press('End')
  await expect(id('strategy-age')).toHaveValue('90')
  await expect(nominal).not.toHaveText(picked)
  await expect
    .poll(() =>
      money.evaluate((el) =>
        Array.from(el.querySelectorAll('td,th')).every((x) => x.scrollWidth <= x.clientWidth + 1)
      )
    )
    .toBe(true)
  await expectNoHorizontalOverflow(page)
  await id('strategy-age').selectOption('average')
  await expect(nominal).toHaveCount(0)
  const monthly = await id('strategy-preview-amount').innerText()
  await page.keyboard.press('Escape')
  await expect(age).toHaveValue('average')
  await expect(amount.locator('strong')).toHaveText(monthly)
})

test('seven-digit withdrawals and their signed difference each stay on one line on a narrow phone', async ({
  page,
}) => {
  test.slow()
  const { id, money, open } = await compare(page, 'de', 1194, 834)
  await id('withdrawal-strategy-percentOfPortfolio').click()
  const savings = id('edit-savings')
  if ((await savings.getAttribute('aria-expanded')) !== 'true') await savings.click()
  const input = page.locator('#editor-currentAssets')
  await input.fill('50000000')
  await input.blur()
  await expect(id('corridor-sale')).toHaveAttribute('data-wide', 'true')
  await expect(id('run-status')).toHaveAttribute('data-state', 'updated')
  await page.setViewportSize({ width: 320, height: 740 })
  await openSection(page, 'withdrawal')
  await open('90')
  await id('strategy-measure-p90').tap()
  await expect(id('strategy-base-nominal')).toHaveText(/\d\.\d{3}\.\d{3}\s€/)
  await expect(id('strategy-change-nominal')).toHaveText(/−\d\.\d{3}\.\d{3}\s€/)
  const broken = await money.evaluate((el) =>
    Array.from(el.querySelectorAll('td,th'))
      .filter((cell) => {
        const range = document.createRange()
        range.selectNodeContents(cell)
        const parts = Array.from(range.getClientRects()).filter((rect) => rect.width > 1)
        return parts.length !== 1 || cell.scrollWidth > cell.clientWidth + 1
      })
      .map((cell) => cell.textContent)
  )
  expect(broken).toEqual([])
  await expectNoHorizontalOverflow(page)
})
