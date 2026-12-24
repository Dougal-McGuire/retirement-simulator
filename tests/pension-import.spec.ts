import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import type { CashFlow } from '@/types'
import { isAuthEnabled, stubSignedIn, stubSignedOut } from './helpers/auth'
import { expect, expectNoHorizontalOverflow, gotoWorkspace, test } from './helpers/workspace'

const year = new Date().getFullYear()
const start = (change: Record<string, unknown>) => ({
  startMonth: null,
  startAge: null,
  isRegular: true,
  monthlyGuaranteed: null,
  monthlyProjected: null,
  lumpSumGuaranteed: null,
  lumpSumProjected: null,
  ...change,
})
const base = {
  statementMonth: '2026-05',
  monthlyIfContributionsStop: null,
  earliestStartAge: null,
  reductionPercentPerMonth: null,
  increase: { kind: 'none', percentPerYear: null },
  priceBasis: 'nominal',
  lastPaymentAge: null,
  hints: [],
  evidence: [{ page: 1, quote: 'Ihre künftige Regelaltersrente: 2.400,00 EUR' }],
}
/** The example plan is 55 and stops working at 60. */
const statutory = {
  ...base,
  provider: 'Deutsche Rentenversicherung',
  product: 'Renteninformation',
  category: 'statutory',
  priceBasis: 'today',
  startOptions: [start({ startMonth: `${year + 12}-08`, monthlyProjected: 2400 })],
  monthlyIfContributionsStop: 1800,
}
const company = {
  ...base,
  provider: 'Musterversicherung',
  product: 'Direktversicherung',
  category: 'occupational',
  startOptions: [
    start({
      startAge: 67,
      monthlyGuaranteed: 400,
      monthlyProjected: 600,
      lumpSumGuaranteed: 90000,
    }),
    start({ startAge: 62, isRegular: false, monthlyGuaranteed: 300, monthlyProjected: 420 }),
  ],
  increase: { kind: 'fixed', percentPerYear: 1 },
  hints: ['Die Kapitalzahlung musst du drei Monate vor Beginn beantragen.'],
}

const pdf = (name: string) => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7'),
})

/** Answers the reading service: one entry per uploaded document, in order. */
async function stubImport(
  page: Page,
  answers: { status?: number; body: unknown }[],
  savedKey: { last4: string } | null = { last4: 'wxyz' }
) {
  await page.route('**/api/pension-import/key', async (route) => {
    const request = route.request()
    if (request.method() === 'DELETE') savedKey = null
    if (request.method() === 'PUT') {
      const { key } = request.postDataJSON() as { key: string }
      if (!key.startsWith('sk-ant-'))
        return route.fulfill({ status: 403, json: { error: 'key-rejected' } })
      savedKey = { last4: key.slice(-4) }
    }
    return route.fulfill({ json: { key: savedKey } })
  })
  const bodies: string[] = []
  await page.route('**/api/pension-import', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { available: true } })
    bodies.push(route.request().postDataBuffer()?.toString('latin1') ?? '')
    const { status = 200, body } = answers[Math.min(bodies.length, answers.length) - 1]
    return route.fulfill({ status, json: body })
  })
  return bodies
}

/** The working plan's entries; a signed-in account has its own storage key. */
const flowsOf = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) =>
      name.startsWith('retirement-simulator-store::u-')
    )
    const state = key ? JSON.parse(localStorage.getItem(key)!).state : null
    return ((state?.draftParams ?? state?.params)?.cashFlows ?? []) as CashFlow[]
  })

async function violationsOf(page: Page) {
  await page.addScriptTag({
    content: readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'),
  })
  await page.waitForTimeout(300)
  return page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import('axe-core') }
    const result = await axe.run('[data-testid="pension-import-dialog"]', {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return result.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((node) => String(node.target)),
    }))
  })
}

test.beforeEach(async ({ page }) => {
  test.skip(!(await isAuthEnabled(page)), 'needs a server with sign-in configured')
})

test('two statements become entries with a start that can still be moved', async ({ page }) => {
  await stubSignedIn(page)
  const bodies = await stubImport(page, [
    { body: { isPensionDocument: true, contracts: [statutory] } },
    { body: { isPensionDocument: true, contracts: [company] } },
  ])
  await gotoWorkspace(page, '/de/simulation#assumptions:flows')
  const list = page.getByTestId('cashflow-list')
  await list.getByTestId('pension-import-open').click()
  const dialog = page.getByTestId('pension-import-dialog')
  await expect(dialog.getByTestId('pension-import-privacy')).toContainText('Anthropic')
  await expect(dialog.getByTestId('pension-import-read')).toBeDisabled()
  await dialog
    .getByTestId('pension-import-files')
    .setInputFiles([pdf('Rente_Erika_Muster.pdf'), pdf('bAV.pdf')])
  expect(bodies).toHaveLength(0)
  await dialog.getByTestId('pension-import-read').click()

  const cards = dialog.getByTestId('pension-import-card')
  await expect(cards).toHaveCount(2)
  // A file name can carry a person's name and stays in the browser.
  expect(bodies.join()).not.toContain('Erika')

  // Which of the two parallel answers came first does not matter.
  const state = cards.filter({ hasText: 'Gesetzliche Rente' }).first()
  const firm = cards.filter({ hasText: 'Betriebliche Altersversorgung' })
  await expect(state.getByTestId('pension-import-amount')).toHaveValue('2.050')
  await expect(state.getByTestId('pension-import-target')).toHaveValue('pension-statutory')
  await state.getByTestId('pension-import-stop').uncheck()
  await expect(state.getByTestId('pension-import-amount')).toHaveValue('2.400')
  await state.getByTestId('pension-import-stop').check()
  await expect(firm.getByTestId('pension-import-growth')).toHaveValue('1')
  await firm.getByTestId('pension-import-start').selectOption('62')
  await expect(firm.getByTestId('pension-import-amount')).toHaveValue('300')
  await expectNoHorizontalOverflow(page)
  await dialog.getByTestId('pension-import-apply').click()
  await expect(dialog).toHaveCount(0)

  await expect.poll(async () => (await flowsOf(page)).length).toBe(10)
  const flows = await flowsOf(page)
  expect(flows.find((flow) => flow.id === 'pension-statutory')).toMatchObject({
    amount: 2050,
    startAge: 67,
    inflationLinked: true,
  })
  const added = flows.find((flow) => flow.name.startsWith('Musterversicherung'))!
  expect(added).toMatchObject({ kind: 'pension', amount: 300, startAge: 62, growthRate: 0.01 })

  // The other starts stay with the entry.
  const row = list.getByTestId(`cashflow-row-${added.id}`)
  await expect(row).toContainText('Beginn wählbar mit 62–67')
  await row.getByRole('button', { name: /^Bearbeiten:/ }).click()
  const starts = list.getByTestId('pension-starts').getByRole('button')
  await expect(starts).toHaveCount(2)
  await expect(starts.first()).toHaveAttribute('aria-pressed', 'true')
  await starts.last().click()
  await list.getByTestId(`cashflow-save-${added.id}`).click()
  await expect
    .poll(async () => (await flowsOf(page)).find((flow) => flow.id === added.id))
    .toMatchObject({ amount: 400, startAge: 67, startOptions: [{ age: 62 }, { age: 67 }] })
})

test('one undo takes the whole import back', async ({ page }) => {
  await stubSignedIn(page)
  await stubImport(page, [{ body: { isPensionDocument: true, contracts: [statutory, company] } }])
  await gotoWorkspace(page, '/en/simulation#assumptions:flows')
  await page.getByTestId('pension-import-open').click()
  await page.getByTestId('pension-import-files').setInputFiles(pdf('a.pdf'))
  await page.getByTestId('pension-import-read').click()
  await page.getByTestId('pension-import-apply').click()
  await expect.poll(async () => (await flowsOf(page)).length).toBe(10)
  await page.getByTestId('pension-import-undo').click()
  await expect.poll(async () => (await flowsOf(page)).length).toBe(9)
  expect((await flowsOf(page)).find((flow) => flow.id === 'pension-statutory')?.amount).toBe(5000)
})

test('last year’s letter on the same pension is not counted again', async ({ page }) => {
  await stubSignedIn(page)
  const older = { ...statutory, statementMonth: '2025-05' }
  await stubImport(page, [{ body: { isPensionDocument: true, contracts: [older, statutory] } }])
  await gotoWorkspace(page, '/de/simulation#assumptions:flows')
  await page.getByTestId('pension-import-open').click()
  await page.getByTestId('pension-import-files').setInputFiles(pdf('a.pdf'))
  await page.getByTestId('pension-import-read').click()
  const cards = page.getByTestId('pension-import-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.last()).toHaveAttribute('data-included', 'false')
  await expect(cards.last()).toContainText('Stand Mai 2025, es gibt eine neuere Mitteilung.')
  await page.getByTestId('pension-import-apply').click()
  await expect.poll(async () => (await flowsOf(page))[0]?.amount).toBe(2050)
  expect(await flowsOf(page)).toHaveLength(9)
})

test('one unreadable document does not hold back the others', async ({ page }) => {
  await stubSignedIn(page)
  await stubImport(page, [
    { status: 422, body: { error: 'no-pension' } },
    { body: { isPensionDocument: true, contracts: [company] } },
  ])
  await gotoWorkspace(page, '/de/simulation#assumptions:flows')
  await page.getByTestId('pension-import-open').click()
  await page.getByTestId('pension-import-files').setInputFiles([pdf('a.pdf'), pdf('b.pdf')])
  await page.getByTestId('pension-import-read').click()
  await expect(page.getByTestId('pension-import-failures')).toContainText(
    'Hier wurde kein Rentenanspruch gefunden.'
  )
  await expect(page.getByTestId('pension-import-card')).toHaveCount(1)
  // Capital instead of a pension: a single payment without a yearly increase.
  await page.getByLabel('Auszahlung').selectOption('lump')
  await expect(page.getByTestId('pension-import-amount')).toHaveValue('90.000')
  await expect(page.getByTestId('pension-import-growth')).toHaveCount(0)
})

test('a visitor without an account is asked to sign in and uploads nothing', async ({ page }) => {
  await stubSignedOut(page)
  const bodies = await stubImport(page, [{ body: {} }])
  await gotoWorkspace(page, '/de/simulation#assumptions:flows')
  await page.getByTestId('pension-import-open').click()
  await expect(page.getByTestId('pension-import-sign-in')).toBeVisible()
  await expect(page.getByTestId('pension-import-files')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pension-import-open')).toBeFocused()
  expect(bodies).toHaveLength(0)
})

test('without the service there is no button', async ({ page }) => {
  await stubSignedIn(page)
  await gotoWorkspace(page, '/de/simulation#assumptions:flows')
  await expect(page.getByTestId('cashflow-add-open')).toBeVisible()
  await expect(page.getByTestId('pension-import-open')).toHaveCount(0)
})

test('an account enters its own API key before anything can be uploaded', async ({ page }) => {
  await stubSignedIn(page)
  await stubImport(page, [{ body: {} }], null)
  await gotoWorkspace(page, '/de/simulation#assumptions:flows')
  await page.getByTestId('pension-import-open').click()
  const dialog = page.getByTestId('pension-import-dialog')
  const field = dialog.getByLabel('API-Schlüssel', { exact: true })
  await expect(field).toHaveAttribute('type', 'password')
  await expect(dialog.getByTestId('pension-import-files')).toHaveCount(0)
  expect(await violationsOf(page)).toEqual([])
  await field.fill('falsch')
  await field.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('nimmt den API-Schlüssel nicht an')
  await field.fill('sk-ant-api03-test-1234')
  await dialog.getByTestId('pension-import-key-save').click()
  await expect(dialog.getByTestId('pension-import-key-saved')).toContainText('API-Schlüssel …1234')
  await expect(dialog.getByTestId('pension-import-files')).toHaveCount(1)
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
  ).not.toContain('sk-ant-')
  await dialog.getByRole('button', { name: 'Entfernen', exact: true }).click()
  await expect(field).toHaveValue('')
})

for (const [width, height] of [
  [1366, 890],
  [390, 844],
] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the review is accessible and fits at ${width}px, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await page.setViewportSize({ width, height })
      await stubSignedIn(page)
      await stubImport(page, [
        { body: { isPensionDocument: true, contracts: [statutory, company] } },
      ])
      await gotoWorkspace(page, '/de/simulation#assumptions:flows')
      await page.getByTestId('pension-import-open').click()
      const dialog = page.getByTestId('pension-import-dialog')
      await expect(dialog.getByTestId('pension-import-key-saved')).toBeVisible()
      expect(await violationsOf(page)).toEqual([])
      await dialog.getByTestId('pension-import-files').setInputFiles(pdf('a.pdf'))
      await dialog.getByTestId('pension-import-read').click()
      await expect(dialog.getByTestId('pension-import-card')).toHaveCount(2)
      expect(await violationsOf(page)).toEqual([])
      await expectNoHorizontalOverflow(page)
    })
  }
}
