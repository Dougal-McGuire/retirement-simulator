import { differencesByAge } from '@/components/workspace/differencesByAge'

describe('asset differences for the visible years', () => {
  it('aligns the saved amounts by age, even with a gap in either series', () => {
    const changes = differencesByAge(
      [53, 54, 57, 58, 59, 60],
      [12, 45, 865, 11, 0, 0],
      [54, 55, 56, 57, 59],
      [44, 49, 39, 815, 20]
    )
    expect(changes.saved).toEqual([null, 44, 815, null, 20, null])
    expect(changes.amounts).toEqual([null, 1, 50, null, -20, null])
    expect(changes.peak).toBe(57)
    expect(changes.above).toBe(50)
    expect(changes.below).toBe(20)
  })

  it('subtracts the same whole euros as the two table cells', () => {
    expect(
      differencesByAge(
        [68, 69, 70],
        [114.51, 114.49, 114.48],
        [68, 69, 70],
        [114.49, 114.51, 114.2]
      ).amounts
    ).toEqual([1, -1, 0])
  })

  it('links to the first largest magnitude across increases and decreases', () => {
    const changes = differencesByAge(
      [60, 61, 62, 63],
      [19, 0, 45, 46],
      [60, 61, 62, 63],
      [10, 33, 12, 23]
    )
    expect(changes.peak).toBe(61)
    expect(changes.above).toBe(33)
    expect(changes.below).toBe(33)
  })

  it('distinguishes no difference from no matching age, with no spurious peak', () => {
    const same = differencesByAge([68], [0], [68], [0])
    expect(same.amounts).toEqual([0])
    expect(same.peak).toBeNull()
    const outside = differencesByAge([75, 76], [100, 200], [59, 60], [0, 20])
    expect(outside.amounts).toEqual([null, null])
    expect(outside.peak).toBeNull()
    expect(outside.above).toBe(0)
    expect(outside.below).toBe(0)
  })
})
