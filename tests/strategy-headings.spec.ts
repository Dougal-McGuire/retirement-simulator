import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  readPersistedState,
  expectNoHorizontalOverflow,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function compare(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation#withdrawal`)
  const id = (name: string) => page.getByTestId(name)
  const table = id('strategy-compare-table')
  const caption = id('strategy-scope')
  const age = id('strategy-compare-age')
  const last = table.locator('tbody tr').last()
  const ready = async () => {
    await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
    await page.evaluate(() => document.fonts.ready)
  }
  await id('withdrawal-tab-compare').tap()
  await ready()
  const pin = async () => {
    await last.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await expect(caption).toBeVisible()
    await expect
      .poll(() =>
        table.evaluate((t) => {
          const note = document
            .querySelector('[data-testid=strategy-scope]')!
            .getBoundingClientRect()
          const head = t.querySelector('thead')!.getBoundingClientRect()
          const r = t.querySelector('tbody tr:last-child')!.getBoundingClientRect()
          const style = getComputedStyle(document.documentElement)
          const top = parseFloat(style.getPropertyValue('--ws-scroll-pad-top'))
          const bottom =
            innerHeight - (parseFloat(style.getPropertyValue('--ws-scroll-pad-bottom')) || 0)
          return (
            note.top >= top - 1 &&
            note.bottom <= head.top + 1 &&
            head.bottom < bottom - 46 &&
            r.bottom > head.bottom + 42 &&
            r.top < bottom
          )
        })
      )
      .toBe(true)
    await expectNoHorizontalOverflow(page)
  }
  return { id, table, age, caption, ready, pin }
}

test('the last rule still shows the inspected age, today’s euros and the actual tested amount', async ({
  page,
}) => {
  test.slow()
  const { id, age, caption, ready, pin } = await compare(page, 'de', 320, 568)
  const before = await readPersistedState(page)
  const date = String((await page.evaluate(() => new Date().getFullYear())) + 23)
  await age.selectOption('78')
  await pin()
  await expect(caption).toContainText('78')
  await expect(caption).toContainText(date)
  await expect(caption).toContainText('Heutige €')
  await id('strategy-compare-details').tap()
  await pin()
  await id('strategy-compare-budget').tap()
  await ready()
  await pin()
  await expect(caption).toContainText('5.241,67')
  const input = id('strategy-budget-target')
  await input.fill('4100,25')
  await pin()
  await expect(caption).toContainText('5.241,67')
  await expect(caption).not.toContainText('4.100,25')
  await input.press('Enter')
  await ready()
  await pin()
  await expect(caption).toContainText('4.100,25')
  await expect(caption).toContainText('Heutige €')
  expect(await readPersistedState(page)).toEqual(before)
})

test('the compact reference keeps room for inspecting and returning to a rule after rotation', async ({
  page,
}) => {
  test.slow()
  const { id, table, age, caption, pin } = await compare(page, 'en', 568, 320)
  await age.selectOption('87')
  await pin()
  await expect(caption).toContainText('87')
  await expect(caption).toContainText('Today’s €')
  // No Details control takes up the first grid row above this breakpoint.
  await page.setViewportSize({ width: 700, height: 320 })
  await pin()
  await page.setViewportSize({ width: 320, height: 568 })
  await pin()
  const inspect = id('strategy-inspect-lifecycleDynamic')
  await inspect.tap()
  await expect(id('strategy-inspector')).toBeVisible()
  await id('strategy-age').selectOption('81')
  await page.keyboard.press('Escape')
  await expect(inspect).toBeFocused()
  await expect(age).toHaveValue('81')
  await expect(caption).toContainText('81')
  await expect
    .poll(() =>
      inspect.evaluate((button) => {
        const head = button.closest('table')!.tHead!
        const rect = button.getBoundingClientRect()
        return (
          rect.top >= head.getBoundingClientRect().bottom - 0.5 &&
          button.contains(
            document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          )
        )
      })
    )
    .toBe(true)
  await age.selectOption('average')
  await pin()
  await expect(id('strategy-overview-target')).toBeInViewport()
  await expect(table).toHaveAccessibleDescription(/5,241.67/)
})

test('the table description separates the year and sample size and includes the spending basis on wide screens', async ({
  page,
}) => {
  const { id, table, age, caption, ready } = await compare(page, 'en', 1366, 890)
  await age.selectOption('78')
  await ready()
  const year = String((await page.evaluate(() => new Date().getFullYear())) + 23)
  await expect(table).toHaveAccessibleDescription(new RegExp(`Age 78.*${year}.*500.*Today`, 'i'))
  expect(await caption.innerText()).not.toContain(year + '500')
  await id('strategy-compare-budget').click()
  await ready()
  await expect(table).toHaveAccessibleDescription(/5,241\.67.*500.*Today/i)
  expect(await caption.innerText()).not.toContain('month500')
})

test('a short landscape phone keeps the rule name, apply action and expanded amounts together', async ({
  page,
}) => {
  test.slow()
  const { id, table, age, ready, pin } = await compare(page, 'de', 568, 320)
  await age.selectOption('78')
  await id('strategy-compare-details').tap()
  const row = table.locator('tbody tr:last-child')
  async function entireRow() {
    await ready()
    await pin()
    await expect
      .poll(() =>
        row.evaluate((r) => {
          const title = r.closest('table')!.tHead!.getBoundingClientRect()
          const last = r.getBoundingClientRect()
          const bar = document.querySelector('[data-testid=mode-bar]')!.getBoundingClientRect()
          return last.top >= title.bottom - 1 && last.bottom <= bar.top + 1
        })
      )
      .toBe(true)
  }
  await entireRow()
  await age.selectOption('average')
  await entireRow()
  await expect(row.getByTestId('strategy-compare-lifetimeSpending')).toBeVisible()
  await expect(row.getByTestId('strategy-compare-held')).toBeVisible()
  await id('strategy-compare-budget').tap()
  await entireRow()
})
