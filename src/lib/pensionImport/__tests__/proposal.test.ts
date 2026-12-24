import { DEFAULT_PARAMS, type CashFlow } from '@/types'
import { cashFlowsEqual, sanitizeCashFlow } from '@/lib/simulation/cashFlows'
import {
  amountAt,
  availableStarts,
  buildProposal,
  buildProposals,
  defaultChoice,
  mergeImported,
  proposalFlow,
  type ImportPlan,
} from '../proposal'
import type { PensionContract } from '../schema'

const names = { statutory: 'Gesetzliche Rente' }
const plan: ImportPlan = {
  currentAge: 55,
  retirementAge: 60,
  endAge: 90,
  baseYear: 2026,
  inflation: 0.025,
  flows: DEFAULT_PARAMS.cashFlows,
}

const start = (change: Partial<PensionContract['startOptions'][number]> = {}) => ({
  startMonth: null,
  startAge: 67,
  isRegular: true,
  monthlyGuaranteed: null,
  monthlyProjected: null,
  lumpSumGuaranteed: null,
  lumpSumProjected: null,
  ...change,
})

const contract = (change: Partial<PensionContract> = {}): PensionContract => ({
  provider: 'Alte Leipziger',
  product: 'Direktversicherung',
  category: 'occupational',
  statementMonth: '2026-05',
  startOptions: [start({ monthlyGuaranteed: 400, monthlyProjected: 600 })],
  monthlyIfContributionsStop: null,
  earliestStartAge: null,
  reductionPercentPerMonth: null,
  increase: { kind: 'none', percentPerYear: null },
  priceBasis: 'nominal',
  lastPaymentAge: null,
  hints: [],
  evidence: [],
  ...change,
})

const statutory = (change: Partial<PensionContract> = {}) =>
  contract({
    provider: 'Deutsche Rentenversicherung',
    product: 'Renteninformation',
    category: 'statutory',
    priceBasis: 'today',
    startOptions: [start({ startMonth: '2038-08', startAge: null, monthlyProjected: 2400 })],
    monthlyIfContributionsStop: 1800,
    ...change,
  })

const flowFor = (source: PensionContract, change = {}, context = plan) => {
  const proposal = buildProposal(source, context, names)!
  return proposalFlow(proposal, { ...defaultChoice(proposal), ...change }, context, {
    id: 'new',
    note: 'note',
  })!
}

describe('the statutory pension', () => {
  it('replaces the seeded entry and keeps following the language', () => {
    const flow = flowFor(statutory())
    expect(flow).toMatchObject({
      id: 'pension-statutory',
      nameKey: 'statutoryPension',
      startAge: 67,
      inflationLinked: true,
      pensionTaxMode: 'statutory',
    })
  })

  it('counts contributions only until the plan stops working', () => {
    // 1,800 today, 600 more over twelve years, five of which are worked.
    expect(flowFor(statutory()).amount).toBe(1800 + 250)
    expect(flowFor(statutory(), { stopContributions: false }).amount).toBe(2400)
  })

  it('offers 63 to 66 with 0.3 % off per month, on what is earned by then', () => {
    const { startOptions } = flowFor(statutory())
    expect(startOptions!.map(({ age }) => age)).toEqual([63, 64, 65, 66, 67])
    expect(startOptions![0]).toEqual({
      age: 63,
      amount: Math.round(2050 * (1 - 0.144)),
      estimated: true,
    })
    expect(startOptions![4]).toEqual({ age: 67, amount: 2050 })

    // Working on: at 63 the last four years are still missing.
    const proposal = buildProposal(statutory(), plan, names)!
    const all = { payout: 'pension', basis: 'projected', stopContributions: false } as const
    expect(availableStarts(proposal, all, plan)[0].amount).toBe(Math.round(2200 * 0.856))
  })

  it('takes a documented early start as it is', () => {
    const proposal = buildProposal(
      statutory({
        startOptions: [
          start({ monthlyProjected: 2400 }),
          start({ startAge: 63, isRegular: false, monthlyProjected: 1883 }),
        ],
      }),
      plan,
      names
    )!
    const all = { payout: 'pension', basis: 'projected', stopContributions: false } as const
    expect(amountAt(proposal, proposal.starts[0], all, plan)).toBe(1883)
    // Stopping at 60 takes it down in proportion: 2,050 of 2,200 are earned.
    expect(amountAt(proposal, proposal.starts[0], { ...all, stopContributions: true }, plan)).toBe(
      Math.round((1883 * 2050) / 2200)
    )
  })

  it('leaves one already being paid alone', () => {
    const old = { ...plan, currentAge: 70, retirementAge: 65 }
    const flow = flowFor(
      statutory({
        startOptions: [start({ startMonth: '2022-03', startAge: null, monthlyProjected: 1700 })],
        monthlyIfContributionsStop: null,
      }),
      {},
      old
    )
    expect(flow).toMatchObject({ startAge: 66, amount: 1700 })
    expect(flow).not.toHaveProperty('startOptions')
  })
})

describe('contracts', () => {
  it('start from the guarantee, fixed in euros, with the contractual increase', () => {
    const source = contract({ increase: { kind: 'fixed', percentPerYear: 1 } })
    expect(flowFor(source)).toMatchObject({
      id: 'new',
      name: 'Alte Leipziger · Direktversicherung',
      amount: 400,
      inflationLinked: false,
      growthRate: 0.01,
      taxablePortion: 1,
    })
    expect(flowFor(source, { basis: 'projected' }).amount).toBe(600)
  })

  it('do not promise an increase that depends on surpluses', () => {
    const flow = flowFor(contract({ increase: { kind: 'profitShare', percentPerYear: 1.5 } }))
    expect(flow).not.toHaveProperty('growthRate')
    expect(
      flowFor(contract({ increase: { kind: 'inflation', percentPerYear: null } })).growthRate
    ).toBe(0.025)
  })

  it('use the deduction the statement names, and none otherwise', () => {
    const early = contract({ earliestStartAge: 65, reductionPercentPerMonth: 0.5 })
    expect(flowFor(early).startOptions).toEqual([
      { age: 65, amount: 352, estimated: true },
      { age: 66, amount: 376, estimated: true },
      { age: 67, amount: 400 },
    ])
    expect(flowFor(contract({ earliestStartAge: 62 }))).not.toHaveProperty('startOptions')
  })

  it('tax a private annuity by its starting age', () => {
    const source = contract({
      category: 'private',
      startOptions: [
        start({ monthlyGuaranteed: 300 }),
        start({ startAge: 62, isRegular: false, monthlyGuaranteed: 230 }),
      ],
    })
    expect(flowFor(source).taxablePortion).toBe(0.17)
    expect(flowFor(source, { startAge: 62 })).toMatchObject({ taxablePortion: 0.21, amount: 230 })
  })

  it('can be paid out as capital', () => {
    const source = contract({
      startOptions: [start({ monthlyGuaranteed: 400, lumpSumGuaranteed: 90_000 })],
    })
    expect(flowFor(source, { payout: 'lump' })).toMatchObject({
      kind: 'income',
      frequency: 'once',
      startAge: 67,
      amount: 90_000,
      taxTreatment: 'ordinary',
    })
  })

  it('keep a hand-typed amount and drop the starts it does not fit', () => {
    const flow = flowFor(statutory(), { amount: 1999 })
    expect(flow.amount).toBe(1999)
    expect(flow).not.toHaveProperty('startOptions')
  })

  it('are left out without a usable amount or start', () => {
    expect(buildProposal(contract({ startOptions: [] }), plan, names)).toBeNull()
    for (const change of [
      { startAge: null, monthlyGuaranteed: 400 },
      { monthlyGuaranteed: null },
      { monthlyGuaranteed: -5 },
      { monthlyGuaranteed: Number.NaN },
    ])
      expect(buildProposal(contract({ startOptions: [start(change)] }), plan, names)).toBeNull()
  })
})

describe('several statements', () => {
  it('count one pension once, from the newest letter', () => {
    const [current, ...older] = buildProposals(
      ['2024-05', '2026-05', '2025-05'].map((statementMonth) => statutory({ statementMonth })),
      plan,
      names
    )
    expect(current).toMatchObject({ statementMonth: '2026-05', outdated: false })
    expect(current.replaces).not.toBeNull()
    expect(older).toHaveLength(2)
    for (const proposal of older) expect(proposal).toMatchObject({ outdated: true, replaces: null })
  })

  it('keep two contracts of the same month, or without a date, side by side', () => {
    for (const statementMonth of ['2026-05', null]) {
      const both = buildProposals(
        [contract({ statementMonth }), contract({ statementMonth })],
        plan,
        names
      )
      expect(both.map((proposal) => proposal.outdated)).toEqual([false, false])
    }
  })

  it('replace one entry only once', () => {
    const proposals = buildProposals([statutory(), statutory()], plan, names)
    expect(proposals.map(({ replaces }) => replaces)).toEqual(['pension-statutory', null])
  })

  it('update the entry a former statement created', () => {
    const first = flowFor(contract())
    const next = { ...plan, flows: mergeImported(plan.flows, [first]) }
    const update = flowFor(
      contract({ startOptions: [start({ monthlyGuaranteed: 420 })] }),
      {},
      next
    )
    const merged = mergeImported(next.flows, [update])
    expect(merged).toHaveLength(plan.flows.length + 1)
    expect(merged.find((flow) => flow.id === 'new')!.amount).toBe(420)
  })
})

describe('the starts kept with an entry', () => {
  const flow = flowFor(statutory())

  it('survive storage and count as a change', () => {
    const stored = sanitizeCashFlow(JSON.parse(JSON.stringify(flow)), 'x')!
    expect(stored).toEqual(flow)
    const { startOptions: _starts, ...without } = flow
    void _starts
    expect(cashFlowsEqual([flow], [without as CashFlow])).toBe(false)
  })

  it('are dropped when malformed, single, or not on a pension', () => {
    const clean = (startOptions: unknown, kind = 'pension') =>
      sanitizeCashFlow({ ...flow, kind, startOptions }, 'x')!.startOptions
    expect(clean([{ age: 67, amount: 5 }])).toBeUndefined()
    expect(clean('x')).toBeUndefined()
    expect(clean([null, { age: 'a', amount: 1 }, { age: 63, amount: -1 }])).toBeUndefined()
    expect(clean(flow.startOptions, 'income')).toBeUndefined()
    expect(
      clean([
        { age: 67, amount: 5 },
        { age: 63, amount: 4, estimated: 'yes' },
      ])
    ).toEqual([
      { age: 63, amount: 4 },
      { age: 67, amount: 5 },
    ])
  })
})
