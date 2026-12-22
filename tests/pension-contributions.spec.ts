import { expect, test } from '@playwright/test'
import type { CashFlow } from '@/types'
import { expectNoHorizontalOverflow, gotoWorkspace, readPersistedState } from './helpers/workspace'

const PENSION = 'pension-statutory'

test('contributions come off a pension and rename the deductions', async ({ page }) => {
  await gotoWorkspace(page, '/de/simulation#assumptions:flows')
  const list = page.getByTestId('cashflow-list')
  const row = list.getByTestId(`cashflow-row-${PENSION}`)
  await row.getByRole('button', { name: /^Bearbeiten:/ }).click()
  await list.getByRole('button', { name: 'Erweiterte Optionen', exact: true }).click()
  const rate = list.locator(`#cashflow-insurance-${PENSION}`)
  const save = list.getByTestId(`cashflow-save-${PENSION}`)
  const double = list.getByTestId('cashflow-insurance-double')
  await expect(rate).toHaveValue('')
  await expect(double).toHaveCount(0)
  await rate.fill('70')
  await save.click()
  await expect(rate).toHaveAttribute('aria-invalid', 'true')
  await expect(rate).toBeFocused()
  await rate.fill('12,4')
  // The example plan already pays for health insurance as an expense.
  await expect(double).toContainText('Krankenversicherung')
  await save.click()

  await expect(row).toContainText(/Kranken- und Pflegeversicherung 12,4\s?%/)
  await expect
    .poll(async () => {
      const flows = (await readPersistedState(page))?.working?.cashFlows as CashFlow[] | undefined
      return flows?.find((flow) => flow.id === PENSION)?.insuranceRate
    })
    .toBe(0.124)

  await page.getByTestId('section-link-cashflow').click()
  await page.getByTestId('cashflow-pension').click()
  const diagram = page.getByTestId('cashflow-sankey')
  await expect(diagram.locator('[data-node="incomeTax"]')).toContainText('Steuern und Beiträge')
  // The stacked list of a narrow canvas has no step between sources and uses.
  if ((await diagram.locator('[data-layout]').getAttribute('data-layout')) === 'sankey') {
    await expect(diagram.locator('[data-node="available"]')).toContainText('Verfügbar nach Abzügen')
  }
  await expect(page.getByTestId('cashflow-tax-total')).toContainText('Steuern und Beiträge')
  await expectNoHorizontalOverflow(page)
})

test('a plan without a health item is offered one until the pension', async ({ page }) => {
  await gotoWorkspace(page, '/en/simulation#assumptions:flows')
  const list = page.getByTestId('cashflow-list')
  const template = list.getByRole('button', { name: /Health insurance until the pension/ })
  await list.getByTestId('cashflow-add-open').click()
  await expect(list.getByRole('button', { name: /Care costs/ })).toBeVisible()
  await expect(template).toHaveCount(0)
  await list
    .getByTestId('cashflow-row-health')
    .getByRole('button', { name: /^Remove:/ })
    .click()
  if (!(await template.isVisible())) await list.getByTestId('cashflow-add-open').click()
  await template.click()
  // From the last salary to the year before the pension.
  await expect(list.locator('[id^="cashflow-start-flow"]')).toHaveValue('60')
  await expect(list.locator('[id^="cashflow-end-flow"]')).toHaveValue('66')
})
