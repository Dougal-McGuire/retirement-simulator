import {
  DEFAULT_PARAMS,
  MARKET_MODELS,
  WITHDRAWAL_STRATEGIES,
  type SimulationParams,
} from '@/types'
import en from '@/i18n/messages/en.json'
import de from '@/i18n/messages/de.json'
import {
  buildAssumptionGroups,
  buildAssumptionRows,
  buildFlowDiffRows,
  buildFlowSwitchRows,
  comparisonFingerprint,
  diffFlowSwitches,
  diffParams,
  flowIndexing,
  isPositionalFlowId,
  matchFlowsAcrossPlans,
  withSwitchesOf,
} from '../planDiff'
import { applyCashFlows, reconcileCashFlows, withCashFlowEnabled } from '../cashFlows'
import type { CashFlow } from '@/types'

const withParams = (overrides: Partial<SimulationParams>): SimulationParams => ({
  ...DEFAULT_PARAMS,
  customExpenses: DEFAULT_PARAMS.customExpenses.map((expense) => ({ ...expense })),
  oneTimeIncomes: [],
  ...overrides,
})

const rowByKey = (rows: ReturnType<typeof buildAssumptionRows>, key: string) =>
  rows.find((row) => row.key === key)

describe('assumption rows', () => {
  it('marks nothing as differing when the plans are identical', () => {
    const rows = buildAssumptionRows([withParams({}), withParams({})])
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.some((row) => row.differs)).toBe(false)
  })

  it('flags only the parameters that actually moved', () => {
    const rows = buildAssumptionRows([
      withParams({}),
      withParams({ retirementAge: 63, annualSavings: 52800 }),
    ])

    expect(
      rows
        .filter((row) => row.differs)
        .map((row) => row.key)
        .sort()
    ).toEqual(['annualSavings', 'bridgeYears', 'retirementAge'])
    expect(rowByKey(rows, 'annualSavings')?.values).toEqual([48000, 52800])
    expect(rowByKey(rows, 'annualSavings')?.kind).toBe('currency')
  })

  it('derives spending totals from the expense list', () => {
    const rows = buildAssumptionRows([
      withParams({
        customExpenses: [
          { id: 'a', name: 'Living', amount: 2000, interval: 'monthly' },
          { id: 'b', name: 'Trips', amount: 6000, interval: 'annual' },
        ],
      }),
    ])

    expect(rowByKey(rows, 'monthlySpending')?.values).toEqual([2500])
    expect(rowByKey(rows, 'annualSpending')?.values).toEqual([30000])
  })

  it('compares three plans at once', () => {
    const rows = buildAssumptionRows([
      withParams({ averageROI: 0.07 }),
      withParams({ averageROI: 0.05 }),
      withParams({ averageROI: 0.07 }),
    ])

    expect(rowByKey(rows, 'averageROI')?.values).toEqual([0.07, 0.05, 0.07])
    expect(rowByKey(rows, 'averageROI')?.differs).toBe(true)
  })

  it('drops optional rows that carry no information', () => {
    const rows = buildAssumptionRows([withParams({ oneTimeIncomes: [] }), withParams({})])
    expect(rowByKey(rows, 'oneTimeIncomes')).toBeUndefined()

    const withIncome = buildAssumptionRows([
      withParams({ oneTimeIncomes: [{ age: 65, amount: 50000, name: 'Bonus' }] }),
      withParams({}),
    ])
    expect(rowByKey(withIncome, 'oneTimeIncomes')?.values).toEqual([50000, 0])
  })

  it('hides dynamic-spending guardrails when no plan uses that strategy', () => {
    const fixed = buildAssumptionRows([
      withParams({ withdrawalStrategy: 'fixedReal' }),
      withParams({ withdrawalStrategy: 'fixedReal' }),
    ])
    expect(rowByKey(fixed, 'dsWithdrawalRate')).toBeUndefined()

    const mixed = buildAssumptionRows([
      withParams({ withdrawalStrategy: 'fixedReal' }),
      withParams({ withdrawalStrategy: 'vanguardDynamic' }),
    ])
    expect(rowByKey(mixed, 'withdrawalStrategy')?.differs).toBe(true)
    expect(rowByKey(mixed, 'dsWithdrawalRate')?.values).toEqual([0.04, 0.04])
  })

  it('shows only the strategy parameters the compared strategies actually read', () => {
    // Guyton-Klinger reads the initial rate but never the Vanguard guardrails,
    // and a "DS ceiling" row next to it would state an assumption the engine
    // did not apply.
    const gk = buildAssumptionRows([
      withParams({ withdrawalStrategy: 'guytonKlinger' }),
      withParams({ withdrawalStrategy: 'guytonKlinger', dsWithdrawalRate: 0.03 }),
    ])
    expect(rowByKey(gk, 'dsWithdrawalRate')?.values).toEqual([0.04, 0.03])
    expect(rowByKey(gk, 'dsCeilingRate')).toBeUndefined()
    expect(rowByKey(gk, 'dsFloorRate')).toBeUndefined()
    expect(rowByKey(gk, 'spendingFloorReal')).toBeUndefined()

    // The percentage rule is the only reader of the real spending floor.
    const percent = buildAssumptionRows([
      withParams({ withdrawalStrategy: 'percentOfPortfolio', spendingFloorReal: 36000 }),
      withParams({ withdrawalStrategy: 'percentOfPortfolio' }),
    ])
    expect(rowByKey(percent, 'spendingFloorReal')?.values).toEqual([36000, 0])
    expect(rowByKey(percent, 'spendingFloorReal')?.kind).toBe('currency')
    expect(rowByKey(percent, 'dsCeilingRate')).toBeUndefined()

    // ...and it is dropped again when nobody set one.
    const noFloor = buildAssumptionRows([
      withParams({ withdrawalStrategy: 'percentOfPortfolio' }),
      withParams({ withdrawalStrategy: 'percentOfPortfolio' }),
    ])
    expect(rowByKey(noFloor, 'spendingFloorReal')).toBeUndefined()

    // One reader among the compared plans is enough to justify the row.
    const mixed = buildAssumptionRows([
      withParams({ withdrawalStrategy: 'fixedReal' }),
      withParams({ withdrawalStrategy: 'percentOfPortfolio', spendingFloorReal: 24000 }),
    ])
    expect(rowByKey(mixed, 'spendingFloorReal')?.values).toEqual([0, 24000])
  })

  it('hides the market model until a plan leaves Monte Carlo', () => {
    const bothDefault = buildAssumptionRows([withParams({}), withParams({})])
    expect(rowByKey(bothDefault, 'marketModel')).toBeUndefined()

    const mixed = buildAssumptionRows([withParams({}), withParams({ marketModel: 'historical' })])
    expect(rowByKey(mixed, 'marketModel')?.values).toEqual(['monteCarlo', 'historical'])
    expect(rowByKey(mixed, 'marketModel')?.differs).toBe(true)
    expect(rowByKey(mixed, 'marketModel')?.kind).toBe('marketModel')
  })

  it('hides the allocation rows until a plan runs a glide path', () => {
    const flat = buildAssumptionRows([withParams({}), withParams({})])
    expect(rowByKey(flat, 'glidePathEnabled')).toBeUndefined()
    expect(rowByKey(flat, 'equityAllocationStart')).toBeUndefined()
    expect(rowByKey(flat, 'bondReturn')).toBeUndefined()

    const glided = buildAssumptionRows([
      withParams({}),
      withParams({ glidePathEnabled: true, equityAllocationEnd: 0.3 }),
    ])
    expect(rowByKey(glided, 'glidePathEnabled')?.values).toEqual(['off', 'on'])
    expect(rowByKey(glided, 'glidePathEnabled')?.kind).toBe('toggle')
    expect(rowByKey(glided, 'equityAllocationEnd')?.values).toEqual([0.4, 0.3])
  })

  it('groups rows in display order and skips empty groups', () => {
    const groups = buildAssumptionGroups([withParams({}), withParams({})])
    expect(groups.map((group) => group.key)).toEqual([
      'timeline',
      'income',
      'spending',
      'market',
      'tax',
      'strategy',
    ])
    // `goals` only materialises once a plan has a bequest target.
    const withGoal = buildAssumptionGroups([
      withParams({ legacyTargetReal: 300000 }),
      withParams({}),
    ])
    expect(withGoal.map((group) => group.key)).toContain('goals')
    expect(
      rowByKey(buildAssumptionRows([withParams({}), withParams({})]), 'legacyTargetReal')
    ).toBeUndefined()
    expect(groups.every((group) => group.rows.length > 0)).toBe(true)
  })
})

describe('diffParams', () => {
  it('returns the changed parameters as from/to pairs', () => {
    const changes = diffParams(
      withParams({}),
      withParams({ annualSavings: Math.round(48000 * 1.1) })
    )

    expect(changes).toEqual([{ key: 'annualSavings', kind: 'currency', from: 48000, to: 52800 }])
  })

  it('reports scaled expenses once, through the monthly total', () => {
    const changes = diffParams(
      withParams({
        customExpenses: [{ id: 'a', name: 'Living', amount: 2000, interval: 'monthly' }],
      }),
      withParams({
        customExpenses: [{ id: 'a', name: 'Living', amount: 1800, interval: 'monthly' }],
      })
    )

    // The annual total and the pension bridge follow from other rows: they show
    // up in the full table but must not pad the short change list.
    expect(changes.map((change) => change.key)).toEqual(['monthlySpending'])
    expect(changes[0]).toMatchObject({ from: 2000, to: 1800 })
  })

  it('leaves derived rows out of the change list', () => {
    const changes = diffParams(withParams({}), withParams({ retirementAge: 62 }))
    expect(changes.map((change) => change.key)).toEqual(['retirementAge'])
  })

  it('caps the number of reported changes', () => {
    const changes = diffParams(
      withParams({}),
      withParams({ retirementAge: 62, annualSavings: 1, monthlyPension: 1, averageROI: 0.01 }),
      3
    )
    expect(changes).toHaveLength(3)
  })

  it('is empty when nothing changed', () => {
    expect(diffParams(withParams({}), withParams({}))).toEqual([])
  })
})

describe('comparisonFingerprint', () => {
  it('ignores the run count, which the comparison clamps itself', () => {
    expect(comparisonFingerprint(withParams({ simulationRuns: 500 }))).toBe(
      comparisonFingerprint(withParams({ simulationRuns: 1200 }))
    )
  })

  it('changes when a compared parameter changes', () => {
    expect(comparisonFingerprint(withParams({}))).not.toBe(
      comparisonFingerprint(withParams({ retirementAge: 61 }))
    )
  })

  it('changes when an expense item is edited without moving the total', () => {
    const before = withParams({
      customExpenses: [
        { id: 'a', name: 'A', amount: 1000, interval: 'monthly' },
        { id: 'b', name: 'B', amount: 1000, interval: 'monthly' },
      ],
    })
    const after = withParams({
      customExpenses: [
        { id: 'a', name: 'A', amount: 1500, interval: 'monthly' },
        { id: 'b', name: 'B', amount: 500, interval: 'monthly' },
      ],
    })

    expect(comparisonFingerprint(before)).not.toBe(comparisonFingerprint(after))
  })

  it('changes when a one-time income moves', () => {
    const before = withParams({ oneTimeIncomes: [{ age: 65, amount: 50000, name: 'Bonus' }] })
    const after = withParams({ oneTimeIncomes: [{ age: 70, amount: 50000, name: 'Bonus' }] })

    expect(comparisonFingerprint(before)).not.toBe(comparisonFingerprint(after))
  })
})

/**
 * The diff layer emits raw values plus a unit tag; the comparison table looks
 * every one of them up in the message catalogue. A row without a label renders
 * as a raw key in production, which no type checks and no snapshot would catch.
 */
describe('cash flows in the comparison', () => {
  const windowed = withParams({
    cashFlows: [
      ...DEFAULT_PARAMS.cashFlows,
      {
        id: 'rent',
        kind: 'income' as const,
        name: 'Rent',
        amount: 900,
        frequency: 'monthly' as const,
        startAge: 62,
        endAge: 70,
      },
    ],
  })

  it('adds scheduled-flow rows only when a plan has some', () => {
    const withoutFlows = buildAssumptionRows([withParams({}), withParams({})])
    expect(rowByKey(withoutFlows, 'scheduledIncome')).toBeUndefined()

    const rows = buildAssumptionRows([windowed, withParams({})])
    const income = rowByKey(rows, 'scheduledIncome')
    // Nine years of €900/month, in today's euros.
    expect(income?.values).toEqual([900 * 12 * 9, 0])
    expect(income?.differs).toBe(true)
    expect(rowByKey(rows, 'scheduledItems')?.values).toEqual([1, 0])
  })

  it('treats a windowed flow as a comparison-relevant change', () => {
    expect(comparisonFingerprint(windowed)).not.toBe(comparisonFingerprint(withParams({})))
    // ...while reordering the same flows is not a change.
    const reordered = withParams({ cashFlows: [...windowed.cashFlows].reverse() })
    expect(comparisonFingerprint(reordered)).toBe(comparisonFingerprint(windowed))
  })
})

describe('assumption rows are translatable', () => {
  const catalogues = [
    ['en', en],
    ['de', de],
  ] as const

  const allRows = [
    ...buildAssumptionRows([
      // The percentage rule is the only reader of `spendingFloorReal`, so the
      // catalogue guard only sees that row through a plan that uses it.
      withParams({ withdrawalStrategy: 'percentOfPortfolio', spendingFloorReal: 30000 }),
      withParams({ withdrawalStrategy: 'guytonKlinger' }),
    ]),
    ...buildAssumptionRows([
      withParams({
        marketModel: 'historical',
        glidePathEnabled: true,
        householdType: 'couple',
        legacyTargetReal: 250000,
        // Also forces the optional cash-flow rows to be emitted.
        cashFlows: [
          ...DEFAULT_PARAMS.cashFlows,
          {
            id: 'rent',
            kind: 'income',
            name: 'Rent',
            amount: 900,
            frequency: 'monthly',
            startAge: 62,
            endAge: 70,
          },
          {
            id: 'roof',
            kind: 'expense',
            name: 'Roof',
            amount: 30000,
            frequency: 'once',
            startAge: 64,
          },
        ],
      }),
      withParams({}),
    ]),
  ]

  it.each(catalogues)('%s labels every row the diff can emit', (_locale, messages) => {
    const rowLabels = messages.plans.comparison.assumptions.rows as Record<string, string>
    for (const row of allRows) {
      expect(rowLabels[row.key]).toBeTruthy()
    }
  })

  it.each(catalogues)('%s names every enumerated value', (_locale, messages) => {
    const controls = messages.parameterControls as unknown as {
      toggle: Record<string, string>
      fields: {
        marketModel: { options: Record<string, { label: string }> }
        withdrawalStrategy: {
          options: Record<string, { label: string; description: string }>
        }
      }
    }

    expect(controls.toggle.on).toBeTruthy()
    expect(controls.toggle.off).toBeTruthy()
    for (const model of MARKET_MODELS) {
      expect(controls.fields.marketModel.options[model]?.label).toBeTruthy()
    }
    for (const strategy of WITHDRAWAL_STRATEGIES) {
      expect(controls.fields.withdrawalStrategy.options[strategy]?.label).toBeTruthy()
      expect(controls.fields.withdrawalStrategy.options[strategy]?.description).toBeTruthy()
    }
  })

  /**
   * The Entnahme section explains the active rule in prose, keyed by the
   * strategy id. A missing entry there renders the raw key, which is the exact
   * failure mode a new strategy invites.
   */
  it.each(catalogues)(
    '%s explains every strategy on the spending surfaces',
    (_locale, messages) => {
      const chart = messages.spendingChart.explanation.strategies as Record<string, string>

      for (const strategy of WITHDRAWAL_STRATEGIES) {
        expect(chart[strategy]).toBeTruthy()
      }
    }
  )

  it.each(catalogues)('%s labels the whole withdrawal planner', (_locale, messages) => {
    const planner = messages.withdrawalPlanner as unknown as {
      steps: Record<string, string>
      corridor: { legend: Record<string, string>; tooltip: Record<string, string> }
      compare: { columns: Record<string, string> }
      stats: Record<string, string>
    }

    for (const key of ['choose', 'tune', 'effect', 'compare']) {
      expect(planner.steps[key]).toBeTruthy()
    }
    for (const key of ['floor', 'ceiling', 'fromIncome', 'fromPortfolio']) {
      expect(planner.corridor.legend[key]).toBeTruthy()
    }
    for (const key of ['strategy', 'success', 'lifetimeSpending', 'floor', 'volatility']) {
      expect(planner.compare.columns[key]).toBeTruthy()
    }
    for (const key of ['firstYear', 'floor', 'volatility', 'success']) {
      expect(planner.stats[key]).toBeTruthy()
    }
  })
})

describe('flow rows in the comparison', () => {
  const inheritance: CashFlow = {
    id: 'inheritance',
    kind: 'income',
    name: 'Erbschaft',
    amount: 80000,
    frequency: 'once',
    startAge: 62,
  }
  const care: CashFlow = {
    id: 'care',
    kind: 'expense',
    name: 'Pflege',
    amount: 2200,
    frequency: 'monthly',
    startAge: 82,
    endAge: 90,
  }
  // Flows-first, as the store writes them: projections follow the flows.
  const plan = (...extra: CashFlow[]) =>
    applyCashFlows(withParams({ cashFlows: [...DEFAULT_PARAMS.cashFlows, ...extra] }))
  const summary = (rows: ReturnType<typeof buildFlowDiffRows>) =>
    rows.map((row) => ({
      key: row.key,
      change: row.change,
      values: row.values,
      termsDiffer: row.termsDiffer,
    }))

  it('is empty for identical plans and for a single plan', () => {
    expect(buildFlowDiffRows([plan(inheritance, care), plan(inheritance, care)])).toEqual([])
    expect(buildFlowDiffRows([plan(inheritance)])).toEqual([])
  })

  it('lists a flow that only one plan has, on either side', () => {
    const rows = buildFlowDiffRows([plan(inheritance), plan(care)])
    expect(summary(rows)).toEqual([
      { key: 'flow:inheritance', change: 'presence', values: ['on', 'absent'], termsDiffer: false },
      { key: 'flow:care', change: 'presence', values: ['absent', 'on'], termsDiffer: false },
    ])
    expect(rows[0].flows[0]).toEqual(inheritance)
    expect(rows[0].flows[1]).toBeNull()
    expect(rows[1].name).toBe('Pflege')
  })

  it('lists a flow present but switched off in one plan as missing from the other', () => {
    const rows = buildFlowDiffRows([plan(), plan(withCashFlowEnabled(inheritance, false))])
    expect(summary(rows)).toEqual([
      {
        key: 'flow:inheritance',
        change: 'presence',
        values: ['absent', 'off'],
        termsDiffer: false,
      },
    ])
  })

  it('keeps the switch row for a flow on in one plan and off in the other', () => {
    const rows = buildFlowDiffRows([
      plan(inheritance),
      plan(withCashFlowEnabled(inheritance, false)),
    ])
    expect(summary(rows)).toEqual([
      { key: 'flow:inheritance', change: 'switch', values: ['on', 'off'], termsDiffer: false },
    ])
  })

  it('lists a flow whose amount, frequency or window differ', () => {
    const rows = buildFlowDiffRows([
      plan(inheritance, care),
      plan({ ...inheritance, amount: 50000 }, { ...care, endAge: 95 }),
    ])
    expect(summary(rows)).toEqual([
      { key: 'flow:inheritance', change: 'terms', values: ['on', 'on'], termsDiffer: true },
      { key: 'flow:care', change: 'terms', values: ['on', 'on'], termsDiffer: true },
    ])
    expect(rows[0].flows.map((flow) => flow?.amount)).toEqual([80000, 50000])
  })

  it('marks a switch row whose terms differ too', () => {
    const rows = buildFlowDiffRows([
      plan(inheritance),
      plan(withCashFlowEnabled({ ...inheritance, amount: 50000 }, false)),
    ])
    expect(summary(rows)).toEqual([
      { key: 'flow:inheritance', change: 'switch', values: ['on', 'off'], termsDiffer: true },
    ])
  })

  it("compares a flow's own window, not the plan's horizon or current age", () => {
    const lifelong: CashFlow = { ...care, id: 'rent', kind: 'income', name: 'Miete' }
    delete lifelong.startAge
    delete lifelong.endAge
    const until: CashFlow = { ...care, id: 'loan', name: 'Kredit' }
    delete until.startAge
    // Same flows; the plans differ in horizon and current age only. The
    // horizon is a row of its own — no flow row may claim a difference.
    const short = applyCashFlows(
      withParams({ currentAge: 40, endAge: 90, cashFlows: [lifelong, until, care] })
    )
    const long = applyCashFlows(
      withParams({ currentAge: 50, endAge: 100, cashFlows: [lifelong, until, care] })
    )
    expect(buildFlowDiffRows([short, long])).toEqual([])
  })

  it('names an explicit window against an unset one: the cells read differently', () => {
    const lifelong: CashFlow = { ...care, id: 'rent', kind: 'income', name: 'Miete' }
    delete lifelong.startAge
    delete lifelong.endAge
    const explicit = {
      ...lifelong,
      startAge: DEFAULT_PARAMS.currentAge,
      endAge: DEFAULT_PARAMS.endAge,
    }
    // "Whole plan" vs "Age 45–95".
    expect(summary(buildFlowDiffRows([plan(lifelong), plan(explicit)]))).toEqual([
      { key: 'flow:rent', change: 'terms', values: ['on', 'on'], termsDiffer: true },
    ])
  })

  it('flags no row whose cells would read the same', () => {
    // An explicit pension start equal to the plan's statutory age reads
    // "From age 67" either way; a payment month is part of the cell.
    const company: CashFlow = {
      id: 'company',
      kind: 'pension',
      name: 'Betriebsrente',
      amount: 300,
      frequency: 'monthly',
    }
    const explicit = { ...company, startAge: DEFAULT_PARAMS.legalRetirementAge }
    expect(buildFlowDiffRows([plan(company), plan(explicit)])).toEqual([])
    expect(
      buildFlowDiffRows([plan(inheritance), plan({ ...inheritance, amount: 80000.4 })])
    ).toEqual([])
    expect(
      summary(
        buildFlowDiffRows([plan(inheritance), plan({ ...inheritance, startDate: '2042-05' })])
      )
    ).toEqual([
      { key: 'flow:inheritance', change: 'terms', values: ['on', 'on'], termsDiffer: true },
    ])
  })

  it('names a different growth rate or inflation link, which no aggregate row shows', () => {
    // Same amount, same window: the budget row reads the same in both plans,
    // the results do not.
    const base = plan()
    const budgetId = base.customExpenses[0].id
    const withFlow = (change: Partial<CashFlow>) =>
      applyCashFlows({
        ...base,
        cashFlows: base.cashFlows.map((flow) =>
          flow.id === budgetId ? { ...flow, ...change } : flow
        ),
      })

    const growing = buildFlowDiffRows([base, withFlow({ growthRate: 0.015 })])
    expect(
      growing.map((row) => [row.key, row.change, row.termsDiffer, row.indexingDiffers])
    ).toEqual([[`flow:${budgetId}`, 'terms', false, true]])

    const fixed = buildFlowDiffRows([base, withFlow({ inflationLinked: false })])
    expect(fixed.map((row) => [row.key, row.indexingDiffers])).toEqual([[`flow:${budgetId}`, true]])

    // Unset and the defaults are the same thing.
    expect(buildFlowDiffRows([base, withFlow({ growthRate: 0, inflationLinked: true })])).toEqual(
      []
    )
    expect(
      buildFlowDiffRows([withFlow({ growthRate: 0.015 }), withFlow({ growthRate: 0.015 })])
    ).toEqual([])
  })

  it('marks only cells that differ from the first displayed plan, including missing items', () => {
    const untaxed = plan(inheritance)
    const taxed = plan({ ...inheritance, taxTreatment: 'ordinary' })
    const off = plan(withCashFlowEnabled(inheritance, false))
    const lower = plan({ ...inheritance, amount: 1200 })
    const growing = plan({ ...care, growthRate: 0.015 })
    expect(buildFlowDiffRows([untaxed, taxed])[0].changes[1]).toEqual({
      amount: false,
      period: false,
      indexing: false,
      tax: true,
    })
    for (const other of [taxed, off, lower, plan()]) {
      expect(buildFlowDiffRows([untaxed, other, untaxed])[0].changes.map(Boolean)).toEqual([
        false,
        true,
        false,
      ])
    }
    expect(buildFlowDiffRows([plan(), untaxed, lower])[0].changes.map(Boolean)).toEqual([
      false,
      true,
      true,
    ])
    expect(buildFlowDiffRows([growing, growing, plan(care)])[0].changes.map(Boolean)).toEqual([
      false,
      false,
      true,
    ])
  })

  it('names the offsetting budget items even when monthly and annual changes cancel', () => {
    const base = plan()
    const changed = applyCashFlows({
      ...base,
      cashFlows: base.cashFlows.map((flow) => {
        if (flow.id === 'food') return { ...flow, amount: flow.amount + 100 }
        if (flow.id === 'vacations') return { ...flow, amount: flow.amount - 1200 }
        return flow
      }),
    })
    expect(buildAssumptionRows([base, changed]).filter((row) => row.differs)).toEqual([])
    expect(buildFlowDiffRows([base, changed]).map((row) => row.key)).toEqual([
      'flow:food',
      'flow:vacations',
    ])
  })

  it('keeps the surviving budget item next to another that was switched off or removed', () => {
    const base = plan()
    const cheaper = base.cashFlows.map((flow) =>
      flow.id === 'food' ? { ...flow, amount: flow.amount - 300 } : flow
    )
    const switched = applyCashFlows({
      ...base,
      cashFlows: cheaper.map((flow) =>
        flow.id === 'entertainment' ? withCashFlowEnabled(flow, false) : flow
      ),
    })
    const removed = applyCashFlows({
      ...base,
      cashFlows: cheaper.filter((flow) => flow.id !== 'entertainment'),
    })
    for (const other of [switched, removed]) {
      expect(buildFlowDiffRows([base, other]).map((row) => row.key)).toEqual([
        'flow:entertainment',
        'flow:food',
      ])
    }
  })

  it('compares the income tax treatment beside switch and presence differences', () => {
    const untaxed = plan(inheritance)
    const taxed = plan({ ...inheritance, taxTreatment: 'ordinary' })
    const fifth = plan({ ...inheritance, taxTreatment: 'oneFifth' })
    const off = plan(withCashFlowEnabled(inheritance, false))
    expect(buildFlowDiffRows([untaxed, plan({ ...inheritance, taxTreatment: 'none' })])).toEqual([])
    for (const [other, change] of [
      [untaxed, 'terms'],
      [off, 'switch'],
      [plan(), 'presence'],
    ] as const) {
      expect(buildFlowDiffRows([taxed, fifth, other])).toMatchObject([
        { key: 'flow:inheritance', taxDiffers: true, change },
      ])
    }
  })

  it('compares the pension mode and a static share only when that mode uses it', () => {
    const base = plan()
    const pension = (change: Partial<CashFlow>) =>
      applyCashFlows({
        ...base,
        cashFlows: base.cashFlows.map((flow) =>
          flow.id === 'pension-statutory' ? { ...flow, ...change } : flow
        ),
      })
    const statutory = pension({ pensionTaxMode: 'statutory' })
    for (const next of [
      statutory,
      pension({ taxablePortion: 0.91123 }),
      pension({ taxablePortion: base.pensionTaxablePortion }),
    ]) {
      expect(buildFlowDiffRows([base, next])).toMatchObject([
        { key: 'flow:pension-statutory', change: 'terms', taxDiffers: true },
      ])
    }
    expect(
      buildFlowDiffRows([statutory, pension({ pensionTaxMode: 'versorgungsbezuege' })])
    ).toHaveLength(1)
    expect(
      buildFlowDiffRows([statutory, pension({ pensionTaxMode: 'statutory', taxablePortion: 0.8 })])
    ).toEqual([])
    expect(
      buildFlowDiffRows([
        base,
        pension({ pensionTaxMode: 'share' }),
        { ...base, pensionTaxablePortion: 0.8 },
      ])
    ).toEqual([])
    const absent = applyCashFlows({
      ...base,
      cashFlows: base.cashFlows.filter((flow) => flow.kind !== 'pension'),
    })
    expect(buildFlowDiffRows([absent, statutory, base])).toMatchObject([
      { key: 'flow:pension-statutory', change: 'presence', taxDiffers: true },
    ])
  })

  it('keeps the fractional percentages the flow editor accepts', () => {
    const at = (growthRate: number) => plan({ ...care, growthRate })
    expect(buildFlowDiffRows([at(-0.0212499), at(-0.0212)])).toMatchObject([
      { key: 'flow:care', indexingDiffers: true },
    ])
    expect(buildFlowDiffRows([at(-0.02125), at(-0.02125000000001)])).toEqual([])
  })

  it('leaves amount changes the aggregate rows already show to them', () => {
    // A lifetime budget item moves the monthly budget row; the statutory
    // pension has its own row.
    const base = plan()
    const changed = applyCashFlows({
      ...base,
      cashFlows: base.cashFlows.map((flow) =>
        flow.id === 'pension-statutory' || flow.id === base.customExpenses[0].id
          ? { ...flow, amount: flow.amount + 100 }
          : flow
      ),
    })
    expect(buildFlowDiffRows([base, changed])).toEqual([])
    expect(
      buildAssumptionRows([base, changed])
        .filter((row) => row.differs)
        .map((row) => row.key)
    ).toEqual(expect.arrayContaining(['monthlyPension', 'monthlySpending']))

    // ...but a budget item added in one plan is named, and so is one that
    // became a windowed flow (which leaves the budget row).
    const budgetItem: CashFlow = {
      id: 'hobby',
      kind: 'expense',
      name: 'Hobby',
      amount: 200,
      frequency: 'monthly',
    }
    expect(summary(buildFlowDiffRows([plan(), plan(budgetItem)]))).toEqual([
      { key: 'flow:hobby', change: 'presence', values: ['absent', 'on'], termsDiffer: false },
    ])
    expect(
      summary(buildFlowDiffRows([plan(budgetItem), plan({ ...budgetItem, endAge: 75 })]))
    ).toEqual([{ key: 'flow:hobby', change: 'terms', values: ['on', 'on'], termsDiffer: true }])
  })

  it('names the statutory pension when its start, end or frequency moves, not its amount', () => {
    const base = plan()
    const moved = (change: Partial<CashFlow>) =>
      applyCashFlows({
        ...base,
        cashFlows: base.cashFlows.map((flow) =>
          flow.id === 'pension-statutory' ? { ...flow, ...change } : flow
        ),
      })
    // Duplicate, move the statutory pension from 67 to 63.
    const earlier = buildFlowDiffRows([base, moved({ startAge: 63 })])
    expect(summary(earlier)).toEqual([
      { key: 'flow:pension-statutory', change: 'terms', values: ['on', 'on'], termsDiffer: true },
    ])
    expect(earlier[0].flows.map((flow) => flow?.startAge)).toEqual([undefined, 63])
    expect(buildFlowDiffRows([base, moved({ endAge: 85 })]).map((row) => row.change)).toEqual([
      'terms',
    ])
    expect(
      buildFlowDiffRows([base, moved({ frequency: 'annual' })]).map((row) => row.change)
    ).toEqual(['terms'])
    // The amount alone is the pension row's business.
    const statutory = base.cashFlows.find((flow) => flow.id === 'pension-statutory')!
    expect(buildFlowDiffRows([base, moved({ amount: statutory.amount + 100 })])).toEqual([])
  })

  it('never names the statutory pension as missing (its row shows 0 €)', () => {
    const base = plan()
    const without = applyCashFlows({
      ...base,
      cashFlows: base.cashFlows.filter((flow) => flow.id !== 'pension-statutory'),
    })
    expect(buildFlowDiffRows([base, without])).toEqual([])
  })

  it('makes no row for a flow switched off in every plan with the same terms', () => {
    const off = withCashFlowEnabled(inheritance, false)
    expect(buildFlowDiffRows([plan(off), plan({ ...off, amount: 1 })])).toEqual([])
  })

  it('orders switch flips first, then missing flows, then changed terms', () => {
    const rows = buildFlowDiffRows([
      plan({ ...care, amount: 100 }, inheritance),
      plan(care, withCashFlowEnabled(inheritance, false), {
        ...inheritance,
        id: 'bonus',
        name: 'Bonus',
      }),
    ])
    expect(rows.map((row) => `${row.change}:${row.key}`)).toEqual([
      'switch:flow:inheritance',
      'presence:flow:bonus',
      'terms:flow:care',
    ])
  })

  it('compares three plans at once', () => {
    const rows = buildFlowDiffRows([plan(inheritance), plan(), plan(inheritance)])
    expect(summary(rows)).toEqual([
      {
        key: 'flow:inheritance',
        change: 'presence',
        values: ['on', 'absent', 'on'],
        termsDiffer: false,
      },
    ])
  })

  describe('matching', () => {
    it('matches by id first, so a renamed flow is the same flow', () => {
      const rows = buildFlowDiffRows([
        plan(inheritance),
        plan({ ...inheritance, name: 'Erbe Tante', amount: 90000 }),
      ])
      expect(summary(rows)).toEqual([
        { key: 'flow:inheritance', change: 'terms', values: ['on', 'on'], termsDiffer: true },
      ])
      expect(rows[0].name).toBe('Erbschaft')
    })

    it('falls back to kind and name for flows whose ids were issued per plan', () => {
      // Two plans migrated separately from legacy arrays: positional ids,
      // swapped between the plans.
      const a = { ...inheritance, id: 'income-0' }
      const b = { ...inheritance, id: 'income-1', name: 'Bonus', amount: 20000 }
      const first = plan(a, b)
      const second = plan(
        { ...b, id: 'income-0' },
        withCashFlowEnabled({ ...a, id: 'income-1' }, false)
      )
      const matched = matchFlowsAcrossPlans([first, second]).filter((item) =>
        item.some((flow) => flow?.kind === 'income')
      )
      expect(matched.map((item) => item.map((flow) => flow?.name))).toEqual([
        ['Erbschaft', 'Erbschaft'],
        ['Bonus', 'Bonus'],
      ])
      expect(summary(buildFlowDiffRows([first, second]))).toEqual([
        { key: 'flow:income-0', change: 'switch', values: ['on', 'off'], termsDiffer: false },
      ])
    })

    it('never pairs two unrelated flows by a shared positional id alone', () => {
      // Both created through the legacy `oneTimeIncomes` path: `income-0`.
      const legacy = (oneTimeIncomes: SimulationParams['oneTimeIncomes']) =>
        applyCashFlows({
          ...withParams({ oneTimeIncomes }),
          cashFlows: reconcileCashFlows({
            cashFlows: DEFAULT_PARAMS.cashFlows,
            oneTimeIncomes,
            currentAge: DEFAULT_PARAMS.currentAge,
          }),
        })
      const a = legacy([{ name: 'Erbschaft', age: 62, amount: 80000 }])
      const b = legacy([{ name: 'Autoverkauf', age: 58, amount: 15000 }])
      expect(a.cashFlows.find((flow) => flow.kind === 'income')?.id).toBe('income-0')
      expect(b.cashFlows.find((flow) => flow.kind === 'income')?.id).toBe('income-0')

      const rows = buildFlowDiffRows([a, b])
      expect(rows.map((row) => `${row.change}:${row.name}`)).toEqual([
        'presence:Erbschaft',
        'presence:Autoverkauf',
      ])
      expect(rows.map((row) => row.values)).toEqual([
        ['on', 'absent'],
        ['absent', 'on'],
      ])
    })

    it.each(['income-0', 'flow-2', 'expense-1', 'income-0-2', 'migrated-monthly-health'])(
      'treats %s as positional',
      (id) => {
        expect(isPositionalFlowId(id)).toBe(true)
        const first = plan({ ...inheritance, id })
        const second = plan({ ...inheritance, id, name: 'Autoverkauf', amount: 15000 })
        expect(buildFlowDiffRows([first, second]).map((row) => row.change)).toEqual([
          'presence',
          'presence',
        ])
      }
    )

    it.each(['flow-1730000000000-k3j9x2a', 'health', 'pension-statutory', 'inheritance'])(
      'keeps matching the real id %s across a rename',
      (id) => {
        expect(isPositionalFlowId(id)).toBe(false)
      }
    )

    it('pairs positional ids when the names agree, a seeded key resolved', () => {
      const keyed: CashFlow = {
        ...inheritance,
        id: 'income-0',
        name: 'Inheritance',
        nameKey: 'demoInheritance',
      }
      const typed: CashFlow = { ...inheritance, id: 'income-0', name: 'erbschaft ', amount: 1 }
      expect(summary(buildFlowDiffRows([plan(keyed), plan(typed)]))).toEqual([
        { key: 'flow:income-0', change: 'terms', values: ['on', 'on'], termsDiffer: true },
      ])
    })

    it('never pairs flows of different kinds that share an id', () => {
      const income = { ...inheritance, id: 'flow-3' }
      const expense: CashFlow = { ...care, id: 'flow-3' }
      const rows = buildFlowDiffRows([plan(income), plan(expense)])
      expect(rows.map((row) => `${row.change}:${row.kind}`)).toEqual([
        'presence:income',
        'presence:expense',
      ])
      // Still one row each, under keys of their own.
      expect(rows.map((row) => row.key)).toEqual(['flow:flow-3', 'flow:flow-3~2'])
    })

    it('matches a seeded flow by its name key across languages', () => {
      const seeded: CashFlow = {
        ...inheritance,
        id: 'a',
        name: 'Inheritance',
        nameKey: 'demoInheritance',
      }
      const rows = buildFlowDiffRows([
        plan(seeded),
        plan({ ...seeded, id: 'b', name: 'Erbschaft', amount: 1 }),
      ])
      expect(rows.map((row) => row.change)).toEqual(['terms'])
    })
  })
})

describe('one matcher for switch rows, flow rows and the save dialog', () => {
  const erbschaft: CashFlow = {
    id: 'income-0',
    kind: 'income',
    name: 'Erbschaft',
    amount: 80000,
    frequency: 'once',
    startAge: 62,
  }
  const bonus: CashFlow = { ...erbschaft, id: 'income-1', name: 'Bonus', amount: 20000 }
  const plan = (...extra: CashFlow[]) =>
    applyCashFlows(withParams({ cashFlows: [...DEFAULT_PARAMS.cashFlows, ...extra] }))
  // Positional ids re-issued per plan, swapped between the two.
  const base = plan(erbschaft, bonus)
  const draft = plan(
    { ...bonus, id: 'income-0' },
    withCashFlowEnabled({ ...erbschaft, id: 'income-1' }, false)
  )

  it('names the flow that was switched, not the one that inherited its id', () => {
    expect(buildFlowSwitchRows([base, draft])).toEqual([
      { id: 'income-0', name: 'Erbschaft', values: ['on', 'off'] },
    ])
    expect(diffFlowSwitches(base, draft)).toEqual([
      {
        key: 'flow:income-0',
        kind: 'flowSwitch',
        from: 'on',
        to: 'off',
        flow: { name: 'Erbschaft' },
      },
    ])
    expect(buildFlowDiffRows([base, draft]).filter((row) => row.change === 'switch')).toHaveLength(
      1
    )
  })

  it('applies the switches to the same pairs, leaving nothing else to report', () => {
    const switched = withSwitchesOf(base, draft)
    expect(
      switched.cashFlows.filter((flow) => flow.enabled === false).map((flow) => flow.name)
    ).toEqual(['Erbschaft'])
    expect(diffParams(switched, draft)).toEqual([])
  })
})

describe('budget vs scheduled classification', () => {
  const row = (params: SimulationParams, key: string) =>
    buildAssumptionRows([params]).find((entry) => entry.key === key)?.values[0]
  const plain: CashFlow = {
    id: 'club',
    kind: 'expense',
    name: 'Verein',
    amount: 100,
    frequency: 'monthly',
  }

  it.each([
    ['a growth rate', { growthRate: 0.02 }],
    ['a fixed nominal amount', { inflationLinked: false }],
  ])('counts a lifetime expense with %s once, in the budget', (_label, extra) => {
    const withPlain = applyCashFlows(withParams({ cashFlows: [plain] }))
    const withExtra = applyCashFlows(withParams({ cashFlows: [{ ...plain, ...extra }] }))
    expect(row(withExtra, 'monthlySpending')).toBe(100)
    expect(row(withExtra, 'monthlySpending')).toBe(row(withPlain, 'monthlySpending'))
    // Not a scheduled flow as well.
    expect(row(withExtra, 'scheduledExpenses')).toBeUndefined()
    expect(row(withExtra, 'scheduledItems')).toBeUndefined()
  })

  it('still schedules a windowed expense', () => {
    const windowed = applyCashFlows(
      withParams({ cashFlows: [{ ...plain, startAge: 70, endAge: 79 }] })
    )
    expect(row(windowed, 'monthlySpending')).toBe(0)
    expect(row(windowed, 'scheduledExpenses')).toBeCloseTo(100 * 12 * 10)
    expect(row(windowed, 'scheduledItems')).toBe(1)
  })

  it('treats an unsanitized pension without inflationLinked as fixed, matching buildCashFlowSeries', () => {
    const pension: CashFlow = {
      id: 'company-pension',
      kind: 'pension',
      name: 'Betriebsrente',
      amount: 500,
      frequency: 'monthly',
      startAge: 67,
    }
    expect(flowIndexing(pension).inflationLinked).toBe(false)
    expect(flowIndexing({ ...pension, inflationLinked: true }).inflationLinked).toBe(true)
  })

  it('taxes scheduled ordinary income with household splitting and pension context', () => {
    const rental: CashFlow = {
      id: 'rent',
      kind: 'income',
      name: 'Miete',
      amount: 3_000,
      frequency: 'monthly',
      startAge: 67,
      endAge: 70,
      taxTreatment: 'ordinary',
    }
    const single = applyCashFlows(withParams({ householdType: 'single', cashFlows: [rental] }))
    const couple = applyCashFlows(withParams({ householdType: 'couple', cashFlows: [rental] }))

    const singleScheduled = row(single, 'scheduledIncome') as number
    const coupleScheduled = row(couple, 'scheduledIncome') as number
    expect(coupleScheduled).toBeGreaterThan(singleScheduled)
  })
})
