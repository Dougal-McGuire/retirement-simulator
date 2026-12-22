import {
  test,
  expect,
  expectNoHorizontalOverflow,
  gotoWorkspace,
  openPanel,
  readPersistedState,
  waitForResults,
} from './helpers/workspace'

const statutory = (state: Awaited<ReturnType<typeof readPersistedState>>) =>
  (state?.working?.cashFlows as Array<Record<string, unknown>>).find(
    (flow) => flow.id === 'pension-statutory'
  )

test('a fixed statutory pension names what it is worth at the end and can switch to today’s euros', async ({
  page,
}) => {
  await gotoWorkspace(page, '/de/simulation')
  await openPanel(page, 'flows')
  const worth = page.getByTestId('cashflow-worth-pension-statutory')
  await expect(worth).toContainText('Mit 90 nur noch 2.107 €/Mon. wert')
  await expect(page.getByTestId('success-pill')).toHaveAttribute('data-value', '91')

  await page.getByTestId('pension-use-today').click()
  await expect(worth).toHaveCount(0)
  await expect(page.locator('#cashflow-price-pension-statutory')).toBeFocused()
  await waitForResults(page)
  // The amount stays; only its meaning changes, and the plan with it.
  expect(statutory(await readPersistedState(page))).toMatchObject({
    amount: 5000,
    inflationLinked: true,
  })
  await expect
    .poll(async () => Number(await page.getByTestId('success-pill').getAttribute('data-value')))
    .toBeGreaterThan(99)
})

test('the pension form asks how the amount is meant and shows both readings on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await gotoWorkspace(page)
  await openPanel(page, 'flows')
  await page
    .getByTestId('cashflow-row-pension-statutory')
    .getByRole('button', { name: /^Edit:/ })
    .click()
  const basis = page.getByRole('group', { name: 'How is this amount meant?' })
  const row = (age: number) =>
    page.getByTestId('pension-worth').getByRole('row', { name: new RegExp(`^${age} `) })
  await expect(basis.getByRole('radio', { name: 'Fixed euro amount' })).toBeChecked()
  await expect(row(67)).toContainText('€3,718')
  await expect(row(90)).toContainText('€2,107')

  await basis.getByText('In today’s euros', { exact: true }).click()
  await page.locator('#cashflow-amount-pension-statutory').fill('2100')
  await expect(row(67)).toHaveText(/67€2,824€2,100/)
  await expect(row(90)).toHaveText(/90€4,984€2,100/)
  // An unusable age leaves no figures standing that belong to another plan.
  await page.locator('#cashflow-start-pension-statutory').fill('12000')
  await expect(page.getByTestId('pension-worth')).toHaveCount(0)
  await page.locator('#cashflow-start-pension-statutory').fill('')
  await expectNoHorizontalOverflow(page)
  await page.getByTestId('cashflow-save-pension-statutory').click()
  expect(statutory(await readPersistedState(page))).toMatchObject({
    amount: 2100,
    inflationLinked: true,
  })
  await expect(page.getByTestId('cashflow-worth-pension-statutory')).toHaveCount(0)
})
