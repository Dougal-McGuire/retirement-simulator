import { existsSync, readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import {
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  groupHeader,
  holdRun,
  openPanel,
  openPlanMenu,
  openSaveAsVariant,
  openSection,
  readPersistedState,
  successRate,
  test,
  waitForResults,
} from './helpers/workspace'

/**
 * Flow switches: every income, expense and pension can be switched off. A
 * switched-off flow stays in the plan (list, storage, sync) but counts in no
 * figure; switching is an ordinary draft edit, the draft can become a plan of
 * its own, and Wirkung measures what each uncertain item is worth.
 *
 * Migrated to the two-pane workspace (docs/specs/2026-11-10-result-in-view.md):
 * the flow list is the column's group "Einnahmen & Ausgaben", which is not
 * closed to see the result. Deleted with the quick levers: the check that the
 * pension slider under Stellschrauben is disabled for a switched-off pension
 * (that slider is gone; the pension is set in its row only).
 */

/** The furnished example plan: part-time income, inheritance, roof, care. */
async function openDemoPlan(page: Page) {
  await page.goto('/de')
  await page.getByTestId('explore-example-plan').first().click()
  await page.waitForURL(/\/de\/simulation/)
  await waitForResults(page)
}

const flowsBody = (page: Page) => page.locator('#plan-editor-expenses')
const flowRow = (page: Page, id: string) => flowsBody(page).getByTestId(`cashflow-row-${id}`)
const flowSwitch = (page: Page, id: string) => flowsBody(page).getByTestId(`cashflow-switch-${id}`)

/** The draft's stored flow list. */
async function storedFlow(page: Page, id: string) {
  const state = await readPersistedState(page)
  const flows = (state?.working?.cashFlows ?? []) as Array<{ id: string; enabled?: boolean }>
  return flows.find((flow) => flow.id === id)
}

test.describe('flow switches in the flow list', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 890 })
  })

  test('a switched-off flow leaves every figure but stays in the plan', async ({ page }) => {
    await openDemoPlan(page)
    const before = await successRate(page)
    await openPanel(page, 'flows')

    const row = flowRow(page, 'demo-inheritance')
    const toggle = row.getByRole('switch', { name: '„Erbschaft“ in der Berechnung' })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    // The switch is the row's first control.
    const first = await row.evaluate(
      (element) => element.querySelector('button, input, select, a[href]')?.id ?? null
    )
    expect(first).toBe('cashflow-switch-demo-inheritance')

    // Keyboard: Space flips it, like any switch.
    await toggle.focus()
    await page.keyboard.press('Space')
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect(toggle).toBeFocused()

    // An ordinary draft edit: unsaved, delta against the saved plan, recomputed.
    const bar = page.getByTestId('result-bar')
    await expect(bar).toHaveAttribute('data-dirty', 'true')
    await expect(page.getByTestId('success-delta')).toBeVisible()
    await expect.poll(() => successRate(page)).not.toBe(before)

    // Muted, tagged, counted apart — and still listed.
    await expect(row).toHaveAttribute('data-enabled', 'false')
    await expect(row.getByTestId('cashflow-off-demo-inheritance')).toHaveText('Aus')
    await expect(flowsBody(page).getByTestId('cashflow-group-income')).toContainText(
      'Einnahmen · 2 · 1 ausgeschaltet'
    )
    await expect(flowsBody(page).getByTestId('cashflow-switched-off-summary')).toContainText(
      '1 Posten ausgeschaltet'
    )
    await expect(
      flowsBody(page).getByTestId('cashflow-timeline').locator('[data-flow-off]')
    ).toHaveCount(1)

    // Stored as a flag on the flow; the legacy projection drops it.
    expect(await storedFlow(page, 'demo-inheritance')).toMatchObject({ enabled: false })
    const state = await readPersistedState(page)
    expect(state?.working?.oneTimeIncomes).toEqual([])

    // The group's header says it, open or closed, and marks the group changed.
    await expect(page.getByTestId('assumption-card-flows')).toContainText('1 aus')
    await expect(page.getByTestId('edit-flows-changed')).toBeVisible()

    // Verwerfen undoes it.
    await page.getByTestId('command-discard').click()
    await expect(bar).not.toHaveAttribute('data-dirty', 'true')
    await expect.poll(() => successRate(page)).toBe(before)
    await openPanel(page, 'flows')
    await expect(flowSwitch(page, 'demo-inheritance')).toHaveAttribute('aria-checked', 'true')
  })

  test('the statutory pension can be switched off, saved and switched back on', async ({
    page,
  }) => {
    await openDemoPlan(page)
    await openPanel(page, 'flows')
    // The group's figures: every pension paying at the statutory age, gross.
    const pensions = flowsBody(page)
    await expect(pensions).toContainText('Renten mit 67')
    await expect(pensions).toContainText('1 Rente · brutto pro Monat')

    await flowSwitch(page, 'pension-statutory').click()
    await expect(flowSwitch(page, 'pension-statutory')).toHaveAttribute('aria-checked', 'false')
    // Said as what it is, not as a "0 €" pension that reads like a missing input.
    await expect(pensions).toContainText('keine Rente · brutto pro Monat · 1 ausgeschaltet')
    await expect(page.getByTestId('assumption-card-flows')).toContainText('1 aus')

    // Saved and reloaded, the pension is still there, still off, amount kept.
    await page.getByTestId('command-save').click()
    await expect(page.getByTestId('result-bar')).not.toHaveAttribute('data-dirty', 'true')
    await page.reload()
    await waitForResults(page)
    const state = await readPersistedState(page)
    expect(state?.storedPlan?.monthlyPension).toBe(0)
    expect(await storedFlow(page, 'pension-statutory')).toMatchObject({
      enabled: false,
      amount: 5000,
    })

    await openPanel(page, 'flows')
    await flowSwitch(page, 'pension-statutory').click()
    await expect(flowsBody(page)).toContainText('1 Rente · brutto pro Monat')
    await expect(page.getByTestId('assumption-card-flows')).not.toContainText('1 aus')
  })

  test('works on a phone, under "Eingaben"', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openDemoPlan(page)
    await openPanel(page, 'flows')
    const toggle = flowSwitch(page, 'demo-care')
    await toggle.scrollIntoViewIfNeeded()
    const box = (await toggle.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(24)
    expect(box.height).toBeGreaterThanOrEqual(24)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expect(page.getByTestId('result-bar')).toHaveAttribute('data-dirty', 'true')
    await expectNoHorizontalOverflow(page)
    const fits = await flowsBody(page).evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1
    )
    expect(fits).toBe(true)
  })
})

test.describe('saving the draft as a new plan', () => {
  test('keeps the source as saved and compares both', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 890 })
    await openDemoPlan(page)

    // Clean: nothing to save as a new plan.
    let menu = await openPlanMenu(page)
    await expect(menu.getByTestId('plan-menu-saveAsNew')).toHaveCount(0)
    await page.keyboard.press('Escape')

    await openPanel(page, 'flows')
    await flowSwitch(page, 'demo-inheritance').click()
    const bar = page.getByTestId('result-bar')
    await expect(bar).toHaveAttribute('data-dirty', 'true')
    // The bar keeps it behind "Speichern ▾"; the plan menu offers it too.
    await expect(bar.getByTestId('command-save-as-new')).toHaveCount(0)

    menu = await openPlanMenu(page)
    await menu.getByTestId('plan-menu-saveAsNew').click()
    const dialog = page.getByTestId('save-draft-dialog')
    await expect(dialog).toBeVisible()
    const changes = dialog.getByTestId('scenario-plan-changes')
    await expect(changes).toContainText('Erbschaft')
    await expect(changes).toContainText('berücksichtigt')
    await expect(changes).toContainText('ausgeschaltet')
    // The switch is the only change: nothing else is listed.
    await expect(changes.getByRole('listitem')).toHaveCount(1)
    await expect(dialog.getByLabel('Name des neuen Plans')).toHaveValue('Ohne Erbschaft')
    await dialog.getByTestId('save-draft-confirm').click()

    // The source is clean, active and unchanged; the new plan holds the draft.
    const toast = page.getByTestId('plan-created-toast')
    await expect(toast).toContainText('„Ohne Erbschaft“ gespeichert')
    await expect(bar).not.toHaveAttribute('data-dirty', 'true')
    await expect(page.getByTestId('plan-menu-trigger')).toContainText('Beispielplan')
    const plans = await page.evaluate(() => {
      const state = JSON.parse(window.localStorage.getItem('retirement-simulator-store')!).state
      return state.plans.map(
        (plan: {
          name: string
          params: { cashFlows: Array<{ id: string; enabled?: boolean }> }
        }) => ({
          name: plan.name,
          inheritance: plan.params.cashFlows.find((flow) => flow.id === 'demo-inheritance')
            ?.enabled,
        })
      )
    })
    expect(plans).toContainEqual({ name: 'Ohne Erbschaft', inheritance: false })
    expect(plans.filter((plan: { name: string }) => plan.name !== 'Ohne Erbschaft')).toContainEqual(
      expect.objectContaining({ inheritance: undefined })
    )

    // "Vergleichen": compare mode with the source and the new plan.
    await toast.getByTestId('plan-created-toast-compare').click()
    await expect(page).toHaveURL(/#compare$/)
    const view = page.getByTestId('compare-view')
    await expect(view.getByRole('button', { name: 'Ohne Erbschaft' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    const switchRow = view.getByRole('row', { name: /^Erbschaft/ })
    await expect(switchRow).toContainText('berücksichtigt')
    await expect(switchRow).toContainText('ausgeschaltet')
  })

  test('"Speichern ▾" in the bar offers it at every width', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 890 })
    await openDemoPlan(page)
    await openPanel(page, 'flows')
    await flowSwitch(page, 'demo-roof').click()
    const caret = page.getByTestId('command-save-more')
    await caret.click()
    const item = page.getByTestId('command-save-as-new')
    await expect(item).toBeVisible()
    await expect(item).toHaveAccessibleName('Als Variante speichern …')
    await item.click()
    await expect(page.getByTestId('save-draft-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('save-draft-dialog')).toHaveCount(0)
    await expect(caret).toBeFocused()

    // Dirty, the bar still fits every width it was tuned for, the plan name is
    // never cut to make room, and the menu is one tap away.
    for (const width of [1024, 1280, 1366, 1440, 1600]) {
      await page.setViewportSize({ width, height: 890 })
      const bar = page.getByTestId('result-bar')
      const overflow = await bar.evaluate((element) => element.scrollWidth - element.clientWidth)
      expect(overflow, `result bar fits at ${width}px`).toBeLessThanOrEqual(0)
      if (width >= 1366) {
        const name = page.getByTestId('plan-menu-trigger').locator('.workspace-plan-trigger-name')
        const clipped = await name.evaluate((element) => element.scrollWidth > element.clientWidth)
        expect(clipped, `plan name whole at ${width}px`).toBe(false)
      }
      await expect(caret).toBeVisible()
    }
    await openSaveAsVariant(page)
  })
})

test.describe('saving the draft as a new plan at the plan limit', () => {
  test('the bar menu item says why it does nothing', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 890 })
    await openDemoPlan(page)
    // Fill the plan list to its limit (12) with copies of the example.
    await page.evaluate(() => {
      const key = 'retirement-simulator-store'
      const parsed = JSON.parse(window.localStorage.getItem(key)!)
      const state = parsed.state
      const active = state.plans.find((plan: { id: string }) => plan.id === state.activePlanId)
      for (let index = 1; state.plans.length < 12; index++) {
        state.plans.push({ ...active, id: `limit-copy-${index}`, name: `Kopie ${index}` })
      }
      window.localStorage.setItem(key, JSON.stringify(parsed))
    })
    await page.reload()
    await waitForResults(page)

    await openPanel(page, 'flows')
    await flowSwitch(page, 'demo-roof').click()
    const bar = page.getByTestId('result-bar')
    await expect(bar).toHaveAttribute('data-dirty', 'true')

    await page.getByTestId('command-save-more').click()
    const item = page.getByTestId('command-save-as-new')
    await expect(item).toBeVisible()
    await expect(item).toHaveAttribute('aria-disabled', 'true')
    // The reason is written in the item, where touch can read it too.
    await expect(item).toContainText('Planlimit erreicht (12)')
    await expect(item).toHaveAccessibleDescription(/Planlimit erreicht \(12\)/)
    // aria-disabled keeps it focusable with its hint; a click does nothing.
    await page.keyboard.press('ArrowDown')
    await expect(item).toBeFocused()
    await item.click({ force: true })
    await expect(page.getByTestId('save-draft-dialog')).toHaveCount(0)
    await expect(bar).toHaveAttribute('data-dirty', 'true')
    await page.keyboard.press('Escape')

    // The plan menu's item agrees.
    const menu = await openPlanMenu(page)
    await expect(menu.getByTestId('plan-menu-saveAsNew')).toHaveAttribute('aria-disabled', 'true')
    await expect(menu).toContainText('Planlimit erreicht (12)')
  })
})

test.describe('Stellschrauben: uncertain items', () => {
  async function waitMeasured(list: Locator) {
    await list.scrollIntoViewIfNeeded()
    await expect(list).toHaveAttribute('data-measure', 'ready', { timeout: 60000 })
  }

  test('lists the events with their measured impact and the same switch', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 890 })
    await openDemoPlan(page)
    await openSection(page, 'levers')
    const list = page.locator('#levers').getByTestId('uncertain-flows')
    await waitMeasured(list)

    // The four events of the example, not its living costs or state pension.
    const rows = list.getByTestId('uncertain-flow')
    await expect(rows).toHaveCount(4)
    for (const control of [rows.first().getByRole('button'), rows.first().getByRole('switch')]) {
      const area = await control.boundingBox()
      expect(area!.width).toBeGreaterThanOrEqual(44)
      expect(area!.height).toBeGreaterThanOrEqual(44)
    }
    const ids = await rows.evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-flow-id'))
    )
    expect([...ids].sort()).toEqual(['demo-care', 'demo-inheritance', 'demo-parttime', 'demo-roof'])
    for (const delta of await list.getByTestId('uncertain-flow-delta').all()) {
      await expect(delta).toHaveText(/^ohne: [+−±]\d+,\d Pkt\.$/)
    }
    // Largest effect first.
    const magnitudes = await list
      .getByTestId('uncertain-flow-delta')
      .evaluateAll((chips) =>
        chips.map((chip) => Math.abs(Number(chip.getAttribute('data-value'))))
      )
    expect(magnitudes).toEqual([...magnitudes].sort((a, b) => b - a))

    // The switch is a draft edit; the impact is re-measured the other way round.
    const inheritance = list.locator('[data-flow-id="demo-inheritance"]')
    await inheritance.getByRole('switch', { name: '„Erbschaft“ in der Berechnung' }).click()
    await expect(page.getByTestId('result-bar')).toHaveAttribute('data-dirty', 'true')
    await expect(inheritance).toHaveAttribute('data-enabled', 'false')
    await waitMeasured(list)
    await expect(inheritance.getByTestId('uncertain-flow-delta')).toHaveText(/^mit: /)

    // The name opens the item's row in the flow list, on its switch.
    const open = inheritance.getByTestId('uncertain-flow-open')
    await expect(open).toHaveAccessibleName(/Erbschaft.*€.*70/)
    await expect(open).toHaveAccessibleDescription(/Einnahmen & Ausgaben/)
    await open.click()
    await expect(groupHeader(page, 'flows')).toHaveAttribute('aria-expanded', 'true')
    await expect(flowSwitch(page, 'demo-inheritance')).toBeFocused()
  })

  test('says when the figures turn to worst-decile euros', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 890 })
    await openDemoPlan(page)
    await openSection(page, 'levers')
    const list = page.locator('#levers').getByTestId('uncertain-flows')
    await waitMeasured(list)
    // Below 100 %: points and a rate, no callout, no unit.
    await expect(list.getByTestId('uncertain-flows-saturated')).toHaveCount(0)
    await expect(list.getByTestId('worst-decile-unit')).toHaveCount(0)

    // A plan that succeeds (nearly) always: every row now compares the worst
    // decile's end assets — and says so.
    //
    // This used to be reached by switching the care costs off. That only
    // saturated the example while its withdrawal rule banked the pension
    // instead of spending it (docs/specs/2026-11-09-withdrawal-rules-with-
    // income.md); since the rule spends it, removing one expense no longer
    // lifts the example to 99 %. The saturation is what this test is about,
    // so it is set up directly — the same example with €5M — and no longer
    // depends on how the example happens to be tuned.
    await page.evaluate(() => {
      const key = 'retirement-simulator-store'
      const parsed = JSON.parse(window.localStorage.getItem(key)!)
      const state = parsed.state
      const active = state.plans.find((plan: { id: string }) => plan.id === state.activePlanId)
      active.params = { ...active.params, currentAssets: 5_000_000 }
      state.params = active.params
      state.draftParams = null
      // Computed for the plan as it was: the page runs the new one on load.
      state.results = null
      window.localStorage.setItem(key, JSON.stringify(parsed))
    })
    await page.reload()
    await waitForResults(page)
    await openSection(page, 'levers')
    await waitMeasured(list)
    const callout = list.getByTestId('uncertain-flows-saturated')
    await expect(callout).toBeVisible()

    // Switching an item off keeps the plan saturated and re-measures the item
    // the other way round ("mit:"), still in worst-decile euros.
    const care = list.locator('[data-flow-id="demo-care"]')
    await care.getByTestId('uncertain-flow-switch').click()
    await expect(care).toHaveAttribute('data-enabled', 'false')
    await waitMeasured(list)
    await expect(callout).toBeVisible()
    await expect(callout).toContainText(
      /^Erfolgsquote bereits [\d,]+\s% — verglichen wird das Vermögen im schwachen Verlauf \(1 von 10 endet darunter\)\.$/
    )
    await expect(care.getByTestId('uncertain-flow-delta')).toHaveText(/^mit: [+−±][\d.,]+/)
    await expect(care.getByTestId('worst-decile-unit')).toHaveText('schwacher Verlauf')
    await expect(care.locator('.sr-only')).toHaveText(
      /^Mit „Pflegekosten“: Vermögen im schwachen Verlauf [+−±].+€, ergibt .+\s€$/
    )
    await expect(care.locator('.sr-only')).not.toContainText('Erfolgsquote')
    const inheritance = list.locator('[data-flow-id="demo-inheritance"]')
    await expect(inheritance.locator('.sr-only')).toHaveText(
      /^Ohne „Erbschaft“: Vermögen im schwachen Verlauf /
    )
    // The stress levers above say the same, with one shared sentence.
    const levers = page.locator('#levers').getByTestId('lever-list')
    await levers.scrollIntoViewIfNeeded()
    await expect(levers).toHaveAttribute('data-measure', 'ready', { timeout: 60000 })
    await expect(levers.getByTestId('stress-lever-saturated')).toHaveText(await callout.innerText())

    // The global euro switch changes the measured P10 comparisons in
    // both lists. No new run or draft edit is needed to change units.
    const currency = page.getByTestId('display-toggle').getByRole('radio')
    const amounts = page.locator('#levers .ws-levers-effect-result')
    const badges = page.locator('#levers .ws-levers-effect .ds-delta')
    const nominal = await amounts.allTextContents()
    const originalDeltas = await badges.allTextContents()
    expect(nominal).toHaveLength(7)
    await currency.nth(1).click()
    await expect(currency.nth(1)).toHaveAttribute('aria-checked', 'true')
    for (const [index, before] of nominal.entries()) {
      await expect(amounts.nth(index)).not.toHaveText(before)
      await expect(badges.nth(index)).not.toHaveText(originalDeltas[index])
    }
    for (const block of [list, levers]) {
      await expect(block.getByTestId('impact-basis')).toContainText('Heutige €')
      await expect(block.getByTestId('impact-basis')).toContainText('92')
      await expect(block).toHaveAttribute('data-measure', 'ready')
    }
    await currency.nth(0).click()
    await expect(amounts).toHaveText(nominal)
    await expect(badges).toHaveText(originalDeltas)
    await expect(levers.getByTestId('impact-basis')).toContainText('Nominale €')

    // Labelled figures still fit a phone (polled: charts re-measure after a resize).
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), {
          message: `no horizontal overflow at ${width}px`,
        })
        .toBeLessThanOrEqual(0)
      await expect
        .poll(
          () =>
            list.evaluate(
              (element) =>
                [...element.querySelectorAll('.ws-levers-flow')].filter(
                  (row) => row.scrollWidth > row.clientWidth + 1
                ).length
            ),
          { message: `uncertain rows fit at ${width}px` }
        )
        .toBe(0)
    }
  })

  test('a failed item comparison retries independently and leaves the switches alone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 })
    await openDemoPlan(page)
    const before = await readPersistedState(page)
    await page.evaluate(() => {
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = new Proxy(post, {
        apply(target, worker, [message, ...rest]) {
          if (
            message?.params?.cashFlows.some(
              (flow: { id: string; enabled?: boolean }) =>
                flow.id === 'demo-inheritance' && flow.enabled === false
            )
          ) {
            Worker.prototype.postMessage = post
            throw new Error('Comparison failed')
          }
          return Reflect.apply(target, worker, [message, ...rest])
        },
      })
    })
    await openSection(page, 'levers')
    const list = page.getByTestId('uncertain-flows')
    await list.scrollIntoViewIfNeeded()
    const retry = list.getByRole('button', { name: 'Vergleich wiederholen' })
    await expect(retry).toBeVisible({ timeout: 30000 })
    await expect(list.getByTestId('uncertain-flow-delta')).toHaveCount(0)
    await expect(list.getByRole('switch', { checked: true })).toHaveCount(4)
    // A visible retry button can have its section heading behind the sticky results.
    const heading = list.getByRole('heading').first()
    await heading.evaluate((el) => {
      const top = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--ws-scroll-pad-top')
      )
      window.scrollBy({ top: el.getBoundingClientRect().bottom - top, behavior: 'instant' })
    })
    await retry.click()
    await waitMeasured(list)
    await expect(list.getByTestId('uncertain-flow-delta')).toHaveCount(4)
    await expect(heading).toBeFocused()
    expect(
      await heading.evaluate((el) => {
        const { left, top } = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(left + 3, top + 3))
      })
    ).toBe(true)
    await expect(retry).toHaveCount(0)
    await expect(list.getByRole('switch', { checked: true })).toHaveCount(4)
    expect(await readPersistedState(page)).toEqual(before)
    await expectNoHorizontalOverflow(page)
  })

  test('says so when the plan has no uncertain items', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 890 })
    await gotoWorkspace(page, '/de/simulation')
    await openSection(page, 'levers')
    const empty = page.locator('#levers').getByTestId('uncertain-flows-empty')
    await expect(empty).toContainText('Keine einmaligen oder befristeten Posten im Plan.')
    await empty.getByTestId('uncertain-flows-add').click()
    await expect(groupHeader(page, 'flows')).toHaveAttribute('aria-expanded', 'true')
    await expect(flowsBody(page)).toBeVisible()
  })

  test('fits a phone and keeps the switches in view when later content grows', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openDemoPlan(page)
    await page.getByTestId('section-link-levers').click()
    const list = page.locator('#levers').getByTestId('uncertain-flows')
    await list.evaluate(async (el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      // A late render below the reader changes the observed page height. Give
      // the resize observer a paint to react before checking the switch.
      const laterContent = document.createElement('div')
      laterContent.style.height = '50px'
      document.body.append(laterContent)
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
    })
    await expect(list).toBeInViewport()
    await expect(list).toHaveAttribute('data-measure', 'ready', { timeout: 60000 })
    const toggle = list.locator('[data-flow-id="demo-inheritance"]').getByRole('switch')
    await expect(toggle).toBeInViewport()
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await expectNoHorizontalOverflow(page)
    const fits = await list.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)
    expect(fits).toBe(true)
  })
})

/**
 * axe-core is a devDependency; AXE_CORE_PATH can point at another
 * `axe.min.js` (axe-core ≥ 4.10) to check against a different version.
 */
const AXE_PATH = process.env.AXE_CORE_PATH ?? require.resolve('axe-core/axe.min.js')

test.describe('accessibility', () => {
  test.skip(!existsSync(AXE_PATH), `axe-core not found at ${AXE_PATH}`)

  async function axeViolations(page: Page, selector: string) {
    await page.addScriptTag({ content: readFileSync(AXE_PATH!, 'utf8') })
    return page.evaluate(async (context) => {
      const axe = (window as unknown as { axe: { run: (...args: unknown[]) => Promise<unknown> } })
        .axe
      const result = (await axe.run(context, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })) as { violations: Array<{ id: string; nodes: Array<{ target: unknown }> }> }
      return result.violations.map((violation) => ({
        id: violation.id,
        targets: violation.nodes.map((node) => node.target),
      }))
    }, selector)
  }

  for (const [width, height] of [
    [1366, 890],
    [390, 844],
  ] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`panel and levers group: no violations at ${width}px, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize({ width, height })
        await openDemoPlan(page)
        await openPanel(page, 'flows')
        await flowSwitch(page, 'demo-inheritance').click()
        await expect(flowRow(page, 'demo-inheritance')).toHaveAttribute('data-enabled', 'false')
        // Measure settled colours: the run the switch started has landed (the
        // live figures dim while one is in flight) and the switch has moved.
        await expect(page.getByTestId('run-status')).toHaveAttribute('data-state', 'updated')
        await page.waitForTimeout(300)
        expect(await axeViolations(page, '[data-testid="edit-panel"]')).toEqual([])

        await openSection(page, 'levers')
        const list = page.locator('#levers').getByTestId('uncertain-flows')
        await list.scrollIntoViewIfNeeded()
        await expect(list).toHaveAttribute('data-measure', 'ready', { timeout: 60000 })
        expect(await axeViolations(page, '[data-testid="uncertain-flows"]')).toEqual([])
      })
    }
  }
})

test.describe('the setup wizard one-off list', () => {
  test('keeps a switched-off one-off listed, dimmed, with the same switch', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 890 })
    await openDemoPlan(page)
    await page.goto('/de/setup')
    // Hydrated: the live preview has computed.
    await expect(page.getByTestId('wizard-live-result')).not.toHaveAttribute(
      'data-success-rate',
      '',
      { timeout: 20000 }
    )

    // Switched off in the cash-flow step …
    await page.getByRole('button', { name: /Einnahmen & Ausgaben/ }).click()
    const flowToggle = page.getByTestId('cashflow-switch-demo-inheritance')
    await flowToggle.click()
    await expect(flowToggle).toHaveAttribute('aria-checked', 'false')

    // … it stays in the one-off list: muted, tagged, with its switch.
    await page.getByRole('button', { name: /Vermögen & Einkommen/ }).click()
    const row = page.getByTestId('one-time-income-row-demo-inheritance')
    await expect(row).toHaveAttribute('data-enabled', 'false')
    await expect(row).toContainText('Erbschaft')
    await expect(row.getByTestId('one-time-income-off-demo-inheritance')).toHaveText('Aus')
    await expect(page.getByTestId('one-time-income-switched-off-summary')).toContainText(
      '1 Posten ausgeschaltet'
    )
    const toggle = row.getByRole('switch', { name: '„Erbschaft“ in der Berechnung' })
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    // The switch is the row's first control, as in the flow list.
    const first = await row.evaluate(
      (element) => element.querySelector('button, input, select, a[href]')?.id ?? null
    )
    expect(first).toBe('one-time-income-switch-demo-inheritance')

    // Editing a switched-off one-off keeps it switched off (and keeps the flow).
    await row.getByRole('button', { name: /^Einnahme bearbeiten/ }).click()
    const editor = page.getByRole('dialog', { name: 'Einnahme bearbeiten' })
    await expect(editor).toContainText('Ausgeschaltet')
    await expect(editor).not.toContainText('verfügbar')
    const amount = page.getByRole('textbox', { name: /^Betrag \(€\): Erbschaft/ })
    await amount.fill('90000')
    await page.getByRole('button', { name: /^Änderungen speichern: Erbschaft/ }).click()
    await expect(row).toHaveAttribute('data-enabled', 'false')
    expect(await storedFlow(page, 'demo-inheritance')).toMatchObject({
      enabled: false,
      amount: 90000,
      nameKey: 'demoInheritance',
      startAge: 70,
    })

    // Switched back on from the one-off list.
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect(row).toHaveAttribute('data-enabled', 'true')
    await expect(row.getByTestId('one-time-income-off-demo-inheritance')).toHaveCount(0)
    await expect(page.getByTestId('one-time-income-switched-off-summary')).toHaveCount(0)
    const stored = await storedFlow(page, 'demo-inheritance')
    expect(stored).toMatchObject({ amount: 90000 })
    expect(stored?.enabled).toBeUndefined()
    const state = await readPersistedState(page)
    expect(state?.working?.oneTimeIncomes).toEqual([
      { name: 'Inheritance', age: 70, amount: 90000 },
    ])
    // One flow, never a re-added duplicate.
    const flows = (state?.working?.cashFlows ?? []) as Array<{ kind: string; frequency: string }>
    expect(
      flows.filter((flow) => flow.kind === 'income' && flow.frequency === 'once')
    ).toHaveLength(1)

    // At phone widths the amount and actions move to the second line.
    // Check both the row itself and its parent for clipping, including
    // after a live resize from the desktop layout.
    await toggle.click()
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(row).toHaveAttribute('data-enabled', 'false')
    const [contentWidth, rowWidth, frameWidth] = await row.evaluate((element) => [
      element.scrollWidth,
      element.clientWidth,
      element.parentElement!.clientWidth,
    ])
    expect(contentWidth).toBeLessThanOrEqual(rowWidth)
    expect(rowWidth).toBeLessThanOrEqual(frameWidth)
    await expect(row.getByRole('button', { name: /^Einnahme bearbeiten/ })).toBeVisible()
    await expect(row.getByRole('button', { name: /^Einnahme entfernen/ })).toBeVisible()
    await expectNoHorizontalOverflow(page)
  })
})

/**
 * A copy of the example plan that differs in flows: the inheritance switched
 * off, the roof gone, care dearer, a boat sale and eight one-off extras added.
 */
async function seedFlowVariant(page: Page) {
  await page.evaluate(() => {
    const key = 'retirement-simulator-store'
    const parsed = JSON.parse(window.localStorage.getItem(key)!)
    const state = parsed.state
    const base = state.plans.find((plan: { id: string }) => plan.id === state.activePlanId)
    type Flow = { id: string; amount: number; enabled?: boolean } & Record<string, unknown>
    const cashFlows: Flow[] = (base.params.cashFlows as Flow[])
      .filter((flow) => flow.id !== 'demo-roof')
      .map((flow) =>
        flow.id === 'demo-inheritance'
          ? { ...flow, enabled: false }
          : flow.id === 'demo-care'
            ? { ...flow, amount: 2500 }
            : flow
      )
    cashFlows.push({
      id: 'variant-boat',
      kind: 'income',
      name: 'Bootsverkauf',
      amount: 15000,
      frequency: 'once',
      startAge: 75,
    })
    for (let index = 1; index <= 8; index++) {
      cashFlows.push({
        id: `variant-extra-${index}`,
        kind: 'expense',
        name: `Extra ${index}`,
        amount: 1000 * index,
        frequency: 'once',
        startAge: 70 + index,
      })
    }
    const { nameKey: _nameKey, ...plan } = base
    void _nameKey
    state.plans.push({
      ...plan,
      id: 'flow-variant',
      name: 'Variante',
      // The legacy projection, in step with the flows (the boat sale is the
      // only switched-on one-off income left).
      params: {
        ...base.params,
        cashFlows,
        oneTimeIncomes: [{ name: 'Bootsverkauf', age: 75, amount: 15000 }],
      },
    })
    window.localStorage.setItem(key, JSON.stringify(parsed))
  })
}

test.describe('compare: flows that set two plans apart', () => {
  test('lists flows only one plan has and changed amounts, capped', async ({ page }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width: 1366, height: 890 })
    await openDemoPlan(page)
    await seedFlowVariant(page)
    await page.goto('/de/simulation#compare')
    await page.reload()
    const view = page.getByTestId('compare-view')
    // Line up the example against the variant only.
    const variant = view.getByRole('button', { name: 'Variante', exact: true })
    await variant.click()
    await expect(variant).toHaveAttribute('aria-pressed', 'true')
    const other = view.getByRole('button', { name: 'Basisplan', exact: true })
    if ((await other.getAttribute('aria-pressed')) === 'true') await other.click()
    await expect(other).toHaveAttribute('aria-pressed', 'false')
    const rows = view.getByTestId('compare-flow-row')
    await expect(rows.first()).toBeVisible({ timeout: 45000 })

    // Eight rows, the switch flip first; the rest behind a button.
    await expect(rows).toHaveCount(8)
    const inheritance = view.getByRole('row', { name: /^Erbschaft/ })
    await expect(inheritance).toHaveAttribute('data-flow-change', 'switch')
    await expect(inheritance).toContainText('berücksichtigt')
    await expect(inheritance).toContainText('ausgeschaltet')

    // Only in the base plan: amount and when, "—" (nicht im Plan) on the other side.
    const roof = view.getByRole('row', { name: /^Dachsanierung/ })
    await expect(roof).toHaveAttribute('data-flow-change', 'presence')
    await expect(roof).toContainText(/28\.000\s€ einmalig/)
    await expect(roof).toContainText('Mit 64')
    await expect(roof).toContainText('nicht im Plan')
    // Only in the variant.
    const boat = view.getByRole('row', { name: /^Bootsverkauf/ })
    await expect(boat).toContainText(/15\.000\s€ einmalig/)
    await expect(boat.locator('td').nth(1)).toContainText('—')

    const more = view.getByTestId('compare-flow-more')
    await expect(more).toHaveText('4 weitere Posten zeigen')
    await more.click()
    await expect(rows).toHaveCount(12)
    // Same flow, other amount: both sides, with the window.
    const care = view.getByRole('row', { name: /^Pflegekosten/ })
    await expect(care).toHaveAttribute('data-flow-change', 'terms')
    await expect(care).toContainText(/2\.200\s€\/Mon\./)
    await expect(care).toContainText(/2\.500\s€\/Mon\./)
    await expect(care).toContainText('Alter 82–90')
    await expect(more).toHaveText('Weniger Posten zeigen')

    // Readable on a phone: nothing spills out of the page or the table.
    await page.setViewportSize({ width: 390, height: 844 })
    await care.scrollIntoViewIfNeeded()
    await expectNoHorizontalOverflow(page)
    const fits = await view
      .locator('.compare-table')
      .evaluate((element) => element.scrollWidth <= element.clientWidth + 1)
    expect(fits).toBe(true)
  })

  test('shows a moved statutory pension start in both the pension row and a flow row', async ({
    page,
  }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width: 1366, height: 890 })
    await openDemoPlan(page)
    // A copy of the example plan whose only change: the statutory pension
    // starts at 63 instead of the plan's statutory age 67.
    await page.evaluate(() => {
      const key = 'retirement-simulator-store'
      const parsed = JSON.parse(window.localStorage.getItem(key)!)
      const state = parsed.state
      const base = state.plans.find((plan: { id: string }) => plan.id === state.activePlanId)
      type Flow = { id: string } & Record<string, unknown>
      const cashFlows = (base.params.cashFlows as Flow[]).map((flow) =>
        flow.id === 'pension-statutory' ? { ...flow, startAge: 63 } : flow
      )
      const { nameKey: _nameKey, ...plan } = base
      void _nameKey
      state.plans.push({
        ...plan,
        id: 'pension-early',
        name: 'Rente mit 63',
        params: { ...base.params, cashFlows },
      })
      window.localStorage.setItem(key, JSON.stringify(parsed))
    })
    await page.goto('/de/simulation#compare')
    await page.reload()
    const view = page.getByTestId('compare-view')
    const early = view.getByRole('button', { name: 'Rente mit 63', exact: true })
    if ((await early.getAttribute('aria-pressed')) !== 'true') await early.click()
    await expect(early).toHaveAttribute('aria-pressed', 'true')
    const other = view.getByRole('button', { name: 'Basisplan', exact: true })
    if ((await other.getAttribute('aria-pressed')) === 'true') await other.click()
    await expect(other).toHaveAttribute('aria-pressed', 'false')

    // The pension row: each plan's own start, highlighted as a change.
    const pensionRow = view
      .locator('tbody tr:not([data-testid="compare-flow-row"])')
      .filter({ has: page.locator('td', { hasText: /^Gesetzliche Rente$/ }) })
    await expect(pensionRow).toBeVisible({ timeout: 45000 })
    await expect(pensionRow).toHaveClass(/ds-row--behind/)
    const amount = (await pensionRow.locator('td').nth(1).innerText()).split('/')[0]
    await expect(pensionRow.locator('td').nth(1)).toHaveText(`${amount}/Mon. ab 67`)
    await expect(pensionRow.locator('td').nth(2)).toHaveText(`${amount}/Mon. ab 63`)

    // …and the flow row that names what moved.
    const flowRow = view.getByTestId('compare-flow-row').filter({ hasText: 'Gesetzliche Rente' })
    await expect(flowRow).toHaveCount(1)
    await expect(flowRow).toHaveAttribute('data-flow-change', 'terms')
    await expect(flowRow.locator('td').nth(1)).toContainText('Ab Alter 67')
    await expect(flowRow.locator('td').nth(2)).toContainText('Ab Alter 63')
  })
})

test('edit one amount in the list, cancel and apply without changing its terms', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'flows')
  const before = await storedFlow(page, 'food')
  const row = flowRow(page, 'food')
  const button = row.getByRole('button', { name: /Betrag.*Lebensmittel/ })
  await expect(button).toContainText('1.200')
  await button.click()
  const amount = row.getByRole('textbox', { name: /Lebensmittel/ })
  await expect(amount).toBeFocused()
  await expect(amount).toHaveValue('1.200')
  await expect(page.locator('#cashflow-name-food')).toHaveCount(0)
  await amount.fill('1400')
  await expect(amount).toHaveValue('1.400')
  await amount.press('Escape')
  await expect(button).toBeFocused()
  expect(await storedFlow(page, 'food')).toEqual(before)
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  await button.press('Enter')
  await amount.fill('0')
  await amount.press('Enter')
  await expect(amount).toHaveAttribute('aria-invalid', 'true')
  await expect(amount).toHaveAccessibleDescription(/über 0/)
  expect(await storedFlow(page, 'food')).toEqual(before)
  await amount.fill('1.400')
  await amount.press('Enter')
  await expect(button).toBeFocused()
  await expect(button).toContainText('1.400')
  await expect(page.getByTestId('success-delta')).toBeInViewport()
  expect(await storedFlow(page, 'food')).toEqual({ ...before, amount: 1400 })
  await button.click()
  await amount.fill('1200')
  await amount.press('Tab')
  await expect(page.getByTestId('command-save')).toHaveCount(0)
  expect(await storedFlow(page, 'food')).toEqual(before)
})

test('direct amount edits on a phone keep switched-off items off and the list in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await gotoWorkspace(page, '/en/simulation')
  await openPanel(page, 'flows')
  const row = flowRow(page, 'health')
  await flowSwitch(page, 'health').click()
  const off = await storedFlow(page, 'health')
  const amountButton = row.getByRole('button', { name: /Change amount/ })
  await expect(amountButton).toBeVisible()
  await amountButton.evaluate((el) => {
    const body = el.closest<HTMLElement>('.ws-panel-body')!
    body.scrollTop += el.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom
  })
  await amountButton.click()
  const amount = row.getByRole('textbox')
  await expect(amount).toBeFocused()
  expect(
    await amount.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  ).toBeGreaterThanOrEqual(16)
  await amount.fill('0')
  await amount.press('Enter')
  await expect(row.getByRole('alert')).toBeInViewport({ ratio: 1 })
  const name = (await row.getByTestId('cashflow-name-health').boundingBox())!
  const field = (await amount.boundingBox())!
  expect(field.y - name.y - name.height).toBeGreaterThanOrEqual(1)
  await amount.fill('2600')
  await expect(amount).toHaveValue('2,600')
  await expectNoHorizontalOverflow(page)
  await amount.press('Enter')
  await expect(amountButton).toContainText('2,600')
  await expect(row).toHaveAttribute('data-enabled', 'false')
  expect(await storedFlow(page, 'health')).toEqual({ ...off, amount: 2600 })
  await expect(page.getByTestId('result-dock')).toBeInViewport()
  await expect(row).toBeInViewport()
})

test('saving an open item after using its Impact switch keeps both changes', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await openDemoPlan(page)
  await openSection(page, 'levers')
  const id = 'demo-inheritance'
  const item = page.getByTestId('uncertain-flows').locator('[data-flow-id="demo-inheritance"]')
  await flowRow(page, id).locator('[data-row-action=edit]').click()
  const name = page.locator('#cashflow-name-demo-inheritance')
  await name.fill('Neue Erbschaft')
  await item.getByTestId('uncertain-flow-switch').click()
  await expect(item).toHaveAttribute('data-enabled', 'false')
  await expect(name).toHaveValue('Neue Erbschaft')
  await page.getByTestId('cashflow-save-demo-inheritance').click()
  await expect(item).toContainText('Neue Erbschaft')
  await expect(item).toHaveAttribute('data-enabled', 'false')
  expect(await storedFlow(page, id)).toMatchObject({
    name: 'Neue Erbschaft',
    enabled: false,
    amount: 80000,
  })
})

test('the spending preview explains when a pending one-off payment stays the same', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1194, height: 834 })
  await openDemoPlan(page)
  await openSection(page, 'levers')
  const rows = page.getByTestId('lever-list')
  await expect(rows).toHaveAttribute('data-measure', 'ready', { timeout: 45000 })
  const id = 'demo-roof'
  await flowRow(page, id).locator('[data-row-action=edit]').click()
  await page.locator('#cashflow-amount-demo-roof').fill('24000')
  await rows.locator('[data-lever="lowerSpending"]').getByTestId('stress-lever-apply').click()
  const prompt = page.getByTestId('spending-pending')
  await expect(prompt).toContainText('24.000 €')
  await expect(prompt).toContainText('Keine Kürzung')
  await expect(prompt).not.toContainText('21.600')
  await prompt.getByRole('button', { name: 'Beides übernehmen' }).click()
  await expect(page.getByTestId('lever-applied-toast')).toBeVisible()
  expect(await storedFlow(page, id)).toMatchObject({ amount: 24000, frequency: 'once' })
  expect(await storedFlow(page, 'demo-care')).toMatchObject({ amount: 1980 })
})

test('the first ranking cannot move an active target under a tap', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1366, height: 890 })
  await openDemoPlan(page)
  // Suspend one real worker job. Neither list has finished ranking yet.
  const first = await holdRun(page, 64)
  await openSection(page, 'levers')
  await first.held()
  const list = page.getByTestId('uncertain-flows')
  const impact = page.getByTestId('lever-list')
  const event = list.locator('[data-flow-id="demo-inheritance"]')
  const toggle = event.getByTestId('uncertain-flow-switch')
  const apply = impact.getByTestId('stress-lever-apply').first()
  await expect(list).toHaveAttribute('data-measure', 'pending')
  await expect(toggle).toBeHidden()
  await expect(event.getByTestId('uncertain-flow-open')).toBeHidden()
  await expect(apply).toBeHidden()
  await first.release()
  await list.scrollIntoViewIfNeeded()
  await expect(list).toHaveAttribute('data-measure', 'ready', { timeout: 45000 })
  const order = () =>
    list.getByTestId('uncertain-flow').evaluateAll((rows) => rows.map((row) => row.dataset.flowId))
  const initial = await order()
  await expect(toggle).toBeVisible()
  await toggle.click()
  await expect(event).toHaveAttribute('data-enabled', 'false')
  // Later recalculations must leave the switches available and in place.
  await expect(toggle).toBeVisible()
  await expect(list).toHaveAttribute('data-measure', 'ready', { timeout: 45000 })
  expect(await order()).toEqual(initial)
  expect(await storedFlow(page, 'demo-inheritance')).toMatchObject({ enabled: false })
  expect((await storedFlow(page, 'demo-parttime'))?.enabled).not.toBe(false)
})
