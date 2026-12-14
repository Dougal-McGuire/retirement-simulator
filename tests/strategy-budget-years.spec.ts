import type { Page } from '@playwright/test'
import {
  test,
  expect,
  gotoWorkspace,
  openSection,
  expectNoHorizontalOverflow,
  readPersistedState,
} from './helpers/workspace'
test.use({ hasTouch: true })

async function budget(page: Page, lang: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await gotoWorkspace(page, `/${lang}/simulation`)
  const id = (s: string) => page.getByTestId(s)
  await openSection(page, 'withdrawal')
  await id('withdrawal-tab-compare').click()
  const table = id('strategy-compare-table')
  await expect(table).toHaveAttribute('aria-busy', 'false', { timeout: 60000 })
  const entry = id('strategy-breakdown-vanguardDynamic')
  await entry.tap()
  const modal = id('strategy-breakdown')
  await expect(modal).toBeVisible()
  const view = id('breakdown-views')
  const total = view.getByRole('radio').first()
  const annual = view.getByRole('radio').last()
  const pick = id('breakdown-age')
  const chart = id('breakdown-chart')
  const gap = id('breakdown-amount')
  const rule = id('breakdown-rule')
  const missed = id('breakdown-missed')
  const held = id('breakdown-met')
  await expect(total).toBeChecked()
  return { id, entry, modal, total, annual, pick, chart, gap, rule, missed, held }
}

test('the most missed year and biggest average gap are different and changing a rule keeps the year', async ({
  page,
}) => {
  test.slow()
  const { id, entry, total, annual, pick, chart, gap, rule, missed, held } = await budget(
    page,
    'de',
    1194,
    834
  )
  const before = await readPersistedState(page)
  await total.press('ArrowRight')
  await expect(annual).toBeFocused()
  await expect(pick).toHaveValue('63')
  await expect(missed).toHaveText('464 von 500')
  await expect(held).toHaveText('36 von 500')
  await expect(gap).toHaveText(/362,70\s*€/)
  await expect(chart).toHaveAttribute('aria-valuetext', /63.*464.*500.*362,70/)
  await id('breakdown-worst').tap()
  await expect(pick).toHaveValue('90')
  await expect(missed).toHaveText('326 von 500')
  await expect(gap).toHaveText(/1\.792,24\s*€/)
  await id('breakdown-common').tap()
  await expect(pick).toHaveValue('63')
  await pick.selectOption('78')
  await expect(held).toHaveText('245 von 500')
  await expect(gap).toHaveText(/1\.165,74\s*€/)
  await rule.selectOption('fixedReal')
  await expect(pick).toHaveValue('78')
  await expect(held).toHaveText('443 von 500')
  await expect(missed).toHaveText('57 von 500')
  await expect(gap).toHaveText(/2\.730,60\s*€/)
  await annual.press('ArrowLeft')
  await expect(id('breakdown-counts')).toBeVisible()
  await expect(id('breakdown-budget')).toContainText('59,4')
  await total.press('ArrowRight')
  await expect(pick).toHaveValue('78')
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  expect(await readPersistedState(page)).toEqual(before)
})

test('the active rule and first year with no missed budgets stay clear after rotating a phone', async ({
  page,
}) => {
  test.slow()
  const { id, entry, annual, pick, chart, gap, rule, missed, held } = await budget(
    page,
    'en',
    320,
    740
  )
  await annual.tap()
  await chart.press('Home')
  await expect(pick).toHaveValue('60')
  await expect(missed).toHaveText('0 of 500')
  await expect(held).toHaveText('500 of 500')
  await expect(gap).toHaveText('—')
  await chart.press('ArrowRight')
  await expect(missed).toHaveText('462 of 500')
  await expect(gap).toHaveText(/€129\.44/)
  await expectNoHorizontalOverflow(page)
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(pick).toHaveValue('61')
  await expect(id('breakdown-change')).toBeInViewport({ ratio: 0.99 })
  await chart.press('End')
  await expect(pick).toHaveValue('90')
  await expect(chart).toHaveAttribute('aria-valuenow', '90')
  await expectNoHorizontalOverflow(page)
  await rule.selectOption('guytonKlinger')
  await expect(pick).toHaveValue('90')
  await expect(missed).toHaveText('324 of 500')
  await id('breakdown-close').tap()
  await expect(entry).toBeFocused()
  await expect(id('strategy-compare-age')).toHaveValue('average')
})

test('the first annual view keeps the age labels and the counts in view above the actions on a short phone', async ({
  page,
}) => {
  test.slow()
  const { modal, annual, chart } = await budget(page, 'de', 568, 320)
  await annual.tap()
  await expect(chart).toBeVisible()
  const visible = async () => {
    await expect
      .poll(() =>
        modal.evaluate((box) => {
          const clip = box.querySelector('.rule-content')!.getBoundingClientRect()
          const targets = [
            '.budget-years-readout',
            '.ws-year-stepper',
            '.ws-gaps-series',
            '.budget-years-header h3',
          ]
          return targets.every((s) => {
            const r = box.querySelector(s)!.getBoundingClientRect()
            return (
              r.top >= clip.top - 1 &&
              r.bottom <= clip.bottom + 1 &&
              r.width > 0 &&
              r.left >= clip.left - 1 &&
              r.right <= clip.right + 1
            )
          })
        })
      )
      .toBe(true)
  }
  await visible()
  const r = (await chart.boundingBox())!
  await chart.tap({ position: { x: r.width * 0.5, y: r.height * 0.5 } })
  await expect(chart).toHaveAttribute('aria-valuenow', '75')
  await visible()
  await page.setViewportSize({ width: 320, height: 568 })
  await visible()
  await expect(chart).toHaveAttribute('aria-valuenow', '75')
  await expectNoHorizontalOverflow(page)
})
