import { DEFAULT_PARAMS, type ShortfallDetails } from '@/types'
import { runMonteCarloSimulation } from '../engine'
import { budgetBreakdown } from '../budgetBreakdown'
import { comparisonBudget, summarizeComparison } from '../strategyComparison'

const summary = {
  affectedPaths: 0,
  atHorizon: 0,
  medianFirstAge: null,
  medianAffectedYears: null,
  medianMonthlyGapReal: null,
}
const mixed: ShortfallDetails = {
  paths: 100,
  bequestOnlyPaths: 5,
  fundedPathsBelowLifestyleFloor: 38,
  funding: { ...summary, affectedPaths: 20 },
  lifestyle: { ...summary, affectedPaths: 50 },
}

describe('budget and spending checks on the same simulated paths', () => {
  it('keeps the legacy-only failures separate without guessing which of them missed the budget', () => {
    expect(budgetBreakdown(mixed)).toEqual({
      fundedHeld: 42,
      fundedBelow: 38,
      gapHeld: 8,
      gapBelow: 12,
      funded: 80,
      gaps: 20,
      bequestOnly: 5,
      successful: 75,
    })
  })

  it('a change to the threshold alone changes neither success nor the number of paths with an expense gap', () => {
    const plan = { ...DEFAULT_PARAMS, retirementAge: 61 }
    const target = comparisonBudget(plan)
    const result = (amount: number) =>
      summarizeComparison(runMonteCarloSimulation({ ...plan, lifestyleFloorMonthlyReal: amount }))
    const base = result(target)
    expect(base.budget).toMatchObject({
      held: 28,
      rate: 5.6,
      paths: 500,
      breakdown: {
        funded: 463,
        fundedHeld: 28,
        fundedBelow: 435,
        gapHeld: 0,
        gapBelow: 37,
        gaps: 37,
        bequestOnly: 0,
        successful: 463,
      },
    })
    expect(base.summary.successRate).toBe(92.6)
    const lower = result(3000)
    expect(lower.budget!.held).toBeGreaterThan(base.budget!.held)
    expect(lower.budget!.breakdown).toMatchObject({ funded: 463, gaps: 37, successful: 463 })
    expect(lower.summary.successRate).toBe(92.6)
  })

  it('uses the historical count for every total, even if a legacy requirement misses', () => {
    const params = {
      ...DEFAULT_PARAMS,
      marketModel: 'historical' as const,
      legacyTargetReal: 3000000,
      lifestyleFloorMonthlyReal: 3800,
    }
    const { budget, summary } = summarizeComparison(runMonteCarloSimulation(params))
    const b = budget!.breakdown!
    expect(budget!.paths).toBe(125)
    expect(b.bequestOnly).toBeGreaterThan(0)
    expect(b.fundedHeld + b.gapHeld).toBe(budget!.held)
    expect(b.fundedBelow + b.gapBelow).toBe(budget!.affectedPaths)
    expect(b.funded + b.gaps).toBe(125)
    expect(b.successful + b.bequestOnly).toBe(b.funded)
    expect((100 * b.successful) / 125).toBeCloseTo(summary.successRate)
  })

  it.each([
    { paths: 0 },
    { lifestyle: null },
    { fundedPathsBelowLifestyleFloor: 51 },
    { fundedPathsBelowLifestyleFloor: 10 },
    { fundedPathsBelowLifestyleFloor: 30.5 },
    { bequestOnlyPaths: 81 },
    { bequestOnlyPaths: -1 },
    { funding: { ...summary, affectedPaths: NaN } },
  ])('does not present a fabricated count for incomplete or inconsistent inputs %j', (change) => {
    expect(budgetBreakdown({ ...mixed, ...change })).toBeNull()
  })
})
