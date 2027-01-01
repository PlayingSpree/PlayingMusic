import { describe, expect, it } from 'vitest'
import { barBeats, beatGroups, betweenPasses, countIn } from './meter'
import type { WrittenBar } from './written'

type Meter = NonNullable<WrittenBar['meter']>
const meter = (beats: number, unit: number, groups?: number[]): Meter => ({
  beats,
  unit,
  ...(groups && { groups }),
})
const bars = (...all: [Meter, length?: number][]): WrittenBar[] => {
  let at = 0
  return all.map(([m, length = m.beats / m.unit]) => {
    const bar = { at, length, meter: m, tempo: 60, fifths: 0 }
    at += length
    return bar
  })
}
const FOUR = meter(4, 4)
const said = (beats: ReturnType<typeof barBeats>) =>
  beats.map(({ click, count }) => (click === 'between' ? '.' : count)).join(' ')

describe('beatGroups', () => {
  it('has a beat to each quarter, and threes in eighths', () => {
    const groups = (...m: Parameters<typeof meter>) => beatGroups(meter(...m))
    expect(groups(4, 4)).toEqual([1, 1, 1, 1])
    expect(groups(3, 8)).toEqual([1, 1, 1])
    expect(groups(6, 8)).toEqual([3, 3])
    expect(groups(12, 8)).toEqual([3, 3, 3, 3])
    expect(groups(5, 8)).toEqual([3, 2])
    expect(groups(7, 8)).toEqual([2, 2, 3])
    expect(groups(7, 8, [3, 2, 2])).toEqual([3, 2, 2])
    expect(groups(8, 8, [3, 3, 2])).toEqual([3, 3, 2])
    // Quarters are counted one by one, however they are written together.
    expect(groups(5, 4, [3, 2])).toEqual([1, 1, 1, 1, 1])
    for (let beats = 1; beats <= 16; beats++) {
      const sum = groups(beats, 8).reduce((a, b) => a + b, 0)
      expect(sum).toBe(beats)
    }
  })
})

describe('barBeats', () => {
  it('accents the first, and counts uneven ones by what is between', () => {
    const [even, uneven] = [meter(6, 8), meter(8, 8, [3, 3, 2])]
    const all = bars([even], [uneven])
    expect(barBeats(all, 0)).toEqual([
      { at: 0, click: 'bar', count: 1 },
      { at: 0.375, click: 'beat', count: 2 },
    ])
    expect(said(barBeats(all, 1))).toBe('1 . . 2 . . 3 .')
    expect(barBeats(all, 1).map(({ at }) => (at - 0.75) * 8)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ])
  })

  it('takes a pickup, and a bar split in two, as the parts they are', () => {
    const all = bars([FOUR, 0.25], [FOUR], [FOUR, 0.75], [FOUR, 0.25], [FOUR])
    expect(barBeats(all, 0)).toEqual([{ at: 0, click: 'beat', count: 4 }])
    expect(said(barBeats(all, 1))).toBe('1 2 3 4')
    expect(said(barBeats(all, 2))).toBe('1 2 3')
    expect(barBeats(all, 3)).toEqual([{ at: 2, click: 'beat', count: 4 }])
    expect(said(barBeats(all, 4))).toBe('1 2 3 4')
  })
})

describe('countIn', () => {
  it('is one bar of the meter it leads into', () => {
    const all = bars([FOUR], [meter(3, 4)], [meter(8, 8, [3, 3, 2])])
    expect(countIn(all, 0).map(({ at }) => at)).toEqual([
      -1, -0.75, -0.5, -0.25,
    ])
    expect(said(countIn(all, 1))).toBe('1 2 3')
    expect(countIn(all, 1)[0]?.at).toBe(0.25)
    expect(said(countIn(all, 2))).toBe('1 . . 2 . . 3 .')
  })

  it('fills up the bar of a pickup, or a bar more where that is too short', () => {
    expect(said(countIn(bars([FOUR, 0.25], [FOUR]), 0))).toBe('1 2 3')
    expect(said(countIn(bars([FOUR, 0.75], [FOUR]), 0))).toBe('1 2 3 4 1')
    expect(countIn(bars([FOUR, 0.75], [FOUR]), 0)[0]?.at).toBe(-1.25)
  })

  it('leads into a note inside a bar as into a pickup', () => {
    const all = bars([FOUR], [FOUR])
    expect(said(countIn(all, 1, 0.75))).toBe('1 2 3')
    expect(said(countIn(all, 1, 0.25))).toBe('1 2 3 4 1')
    // Off the beat, after the beat it follows.
    expect(said(countIn(all, 1, 0.875))).toBe('1 2 3 4')
    expect(countIn(all, 1, 0.875).at(-1)?.at).toBe(1.75)
  })

  it('counts four where a file says nothing', () => {
    expect(said(countIn([{ at: 0, tempo: 0, fifths: 0 }], 0))).toBe('1 2 3 4')
    expect(countIn([], 0)).toHaveLength(4)
  })
})

describe('betweenPasses', () => {
  const all = bars([FOUR], [FOUR], [FOUR], [meter(3, 4)])
  const between = (
    from: [number, number?],
    to: [number, number?],
    countsIn = false,
  ) => {
    const loop = { from: from[0], start: from[1], to: to[0], end: to[1] }
    const { length, beats } = betweenPasses(all, loop, countsIn)
    return [length, said(beats)]
  }

  const around = (piece: WrittenBar[], to: number, countsIn = false) => {
    const { length, beats } = betweenPasses(piece, { from: 0, to }, countsIn)
    return [length, said(beats)]
  }

  it('is nothing where the loop is over just before its pickup', () => {
    expect(between([0, 0.75], [2, 0.75])).toEqual([0, ''])
  })

  it('has the beats missing to whole bars', () => {
    expect(between([0, 0.75], [2])).toEqual([0.75, '1 2 3'])
    expect(between([0, 0.75], [2, 0.5])).toEqual([0.25, '3'])
    expect(between([0], [2, 0.75])).toEqual([0.25, '4'])
    expect(between([0, 0.5], [2, 0.75])).toEqual([0.75, '4 1 2'])
    // Over off the beat, which goes on where it was.
    expect(between([0, 0.75], [2, 0.625])).toEqual([0.125, ''])
  })

  it('finishes the bar in its own meter, then begins the other', () => {
    expect(between([0, 0.75], [3, 0.5])).toEqual([1, '3 1 2 3'])
  })

  it('finishes the bar before one is counted in', () => {
    expect(between([0, 0.75], [2, 0.75], true)).toEqual([1, '4 1 2 3'])
    expect(between([0, 0.75], [2], true)).toEqual([0.75, '1 2 3'])
  })

  it('fills up a pickup bar, and a last bar short of it', () => {
    const full = bars([FOUR, 0.25], [FOUR], [FOUR])
    expect(around(full, 2)).toEqual([0.75, '1 2 3'])
    const short = bars([FOUR, 0.25], [FOUR], [FOUR, 0.75])
    expect(around(short, 2)).toEqual([0, ''])
    expect(around(short, 2, true)).toEqual([1, '4 1 2 3'])
  })

  it('has nothing to add to a bar longer than its meter', () => {
    const long = bars([FOUR], [FOUR, 1.25])
    expect(around(long, 1)).toEqual([0, ''])
  })

  it('is as it was for whole bars', () => {
    expect(between([0], [2])).toEqual([0, ''])
    expect(between([0], [2], true)).toEqual([1, '1 2 3 4'])
  })
})
