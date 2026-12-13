import { buildFanGeometry } from '../fanGeometry'
import { visibleFanTicks } from '../fanTicks'

describe('labelling a selected asset year', () => {
  const geometry = (start: number, end: number) =>
    buildFanGeometry(
      Array.from({ length: end - start + 1 }, (_, i) => start + i),
      [],
      { minPeak: 100 }
    )
  it('adds a selected year between the ordinary ticks and retains distant ticks', () => {
    const plot = geometry(55, 90)
    const ticks = visibleFanTicks(plot, 61, 320)
    expect(ticks.map((t) => t.age)).toEqual([55, 61, 65, 70, 75, 80, 85, 90])
    expect(ticks.find((t) => t.active)).toMatchObject({ age: 61, leftPct: plot.agePct(61) })
    expect(plot.axisTicks.map((t) => t.age)).toContain(60)
  })

  it('reserves the selected label and never overlaps nearby dates even in the final year', () => {
    for (const [low, high] of [
      [16, 110],
      [55, 90],
      [61, 64],
      [91, 110],
      [100, 110],
      [107, 110],
      [110, 110],
    ]) {
      const plot = geometry(low, high)
      for (const width of [152, 210, 270, 321, 670, 1560]) {
        for (let age = low; age <= high; age++) {
          const ticks = visibleFanTicks(plot, age, width)
          const unique = ticks.filter((t) => t.active)
          if (
            unique.length !== 1 ||
            unique[0]?.age !== age ||
            ticks.some(
              (t, i) => t.start < 0 || t.end > width || (i > 0 && ticks[i - 1].end + 3 > t.start)
            )
          )
            throw new Error(JSON.stringify({ low, high, width, age, ticks }))
        }
      }
    }
  })
})
