import { ageWindow, clampChartRange, sliceChartRange } from '../chartRange'

describe('chartRange', () => {
  it('clamps an index range to available data', () => {
    expect(clampChartRange({ startIndex: -3, endIndex: 99 }, 5)).toEqual({
      startIndex: 0,
      endIndex: 4,
    })
  })

  it('keeps at least one point visible', () => {
    expect(clampChartRange({ startIndex: 4, endIndex: 2 }, 5)).toEqual({
      startIndex: 4,
      endIndex: 4,
    })
  })

  it('returns the selected inclusive slice', () => {
    expect(sliceChartRange([10, 20, 30, 40], { startIndex: 1, endIndex: 2 })).toEqual([20, 30])
  })
})

describe('age windows', () => {
  const ages = Array.from({ length: 36 }, (_, i) => 55 + i)
  it('moves each phase with the first retirement year and keeps that year out of work', () => {
    expect(ageWindow('work', ages, 60)).toEqual({ startIndex: 0, endIndex: 4 })
    expect(ageWindow('retirement', ages, 60)).toEqual({ startIndex: 5, endIndex: 35 })
    expect(ageWindow('retirement', ages, 66)).toEqual({ startIndex: 11, endIndex: 35 })
    expect(ageWindow('all', ages, 66)).toEqual({ startIndex: 0, endIndex: 35 })
  })

  it('keeps hand-picked ages stable after editing the timeline, clipping to its new bounds', () => {
    const range = { from: 58, to: 73 }
    expect(ageWindow(range, ages.slice(2), 60)).toEqual({ startIndex: 1, endIndex: 16 })
    expect(ageWindow(range, ages.slice(5, 15), 60)).toEqual({ startIndex: 0, endIndex: 9 })
  })

  it('falls back to the full chart if a phase or range has fewer than two observations', () => {
    const full = { startIndex: 0, endIndex: 35 }
    expect(ageWindow('work', ages, 56)).toEqual(full)
    expect(ageWindow('retirement', ages, 90)).toEqual(full)
    expect(ageWindow({ from: 90, to: 99 }, ages, 60)).toEqual(full)
    expect(ageWindow({ from: 48, to: 54 }, ages, 60)).toEqual(full)
    expect(ageWindow('work', [58], 60)).toEqual({ startIndex: 0, endIndex: 0 })
    expect(ageWindow('retirement', [], 60)).toEqual({ startIndex: 0, endIndex: 0 })
  })
})
