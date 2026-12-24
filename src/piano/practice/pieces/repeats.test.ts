import { describe, expect, it } from 'vitest'
import { barBeats } from './meter'
import {
  barOrder,
  barsShown,
  jumpAhead,
  playOut,
  writtenPasses,
} from './repeats'
import { pieceClock } from './sound'
import { written } from './testing'
import type { WrittenBar } from './written'

// Bar 1 to the end of bar 3 twice, with a first and a second ending: 3 and 4.
const ENDINGS = [0, 1, 2, 3, 1, 2, 4, 5]

const four = (at: number, more: Partial<WrittenBar> = {}): WrittenBar => ({
  ...{ at, tempo: 120, fifths: 0, length: 1 },
  ...{ meter: { beats: 4, unit: 4 }, ...more },
})
const BARS = [0, 1, 2, 3, 4, 5].map((at) => four(at))
const each = (...midis: number[]) =>
  midis.map((midi, at) => written({ at, midi }))

describe('barOrder', () => {
  const places = (...bars: number[]) =>
    bars.flatMap((bar) => [0, 0.5].map((at) => ({ bar, at: bar + at })))

  it('is the bars as they come, one that is its own repeat too', () => {
    expect(barOrder(places(...ENDINGS), 6)).toEqual(ENDINGS)
    expect(barOrder(places(0, 1, 1, 2), 3)).toEqual([0, 1, 1, 2])
  })

  it('is nothing for a piece without repeats', () => {
    expect(barOrder(places(0, 1, 2), 3)).toBeUndefined()
  })

  it('keeps a bar written without anything in it', () => {
    // The library goes through such a bar without stopping.
    expect(barOrder(places(0, 2, 3), 4)).toBeUndefined()
    expect(barOrder(places(1, 2, 3), 4)).toBeUndefined()
    expect(barOrder(places(0, 2, 0, 2, 4), 5)).toEqual([0, 1, 2, 0, 1, 2, 3, 4])
    // But not an ending that has had its turn.
    expect(barOrder(places(0, 1, 0, 2), 3)).toEqual([0, 1, 0, 2])
  })

  it('gives up on a file that never ends', () => {
    function* forever() {
      for (;;) yield { bar: 0, at: 0 }
    }
    expect(barOrder(forever(), 3)).toBeUndefined()
  })
})

describe('playOut', () => {
  it('plays each ending in its turn', () => {
    const piece = playOut(
      { notes: each(60, 61, 62, 63, 64, 65), bars: BARS },
      ENDINGS,
    )
    expect(piece.notes.map(({ midi }) => midi)).toEqual([
      60, 61, 62, 63, 61, 62, 64, 65,
    ])
    expect(piece.notes.map(({ at, bar }) => [at, bar])).toEqual(
      ENDINGS.map((_, i) => [i, i]),
    )
    // Both times it is the same note on the page.
    expect(piece.notes[4]?.page).toBe(piece.notes[1]?.page)
  })

  it('goes back to the tempo of where it goes back to', () => {
    const bars = [
      four(0),
      four(1),
      four(2, { tempo: 60, tempos: [{ at: 2.5, tempo: 40 }] }),
      four(3, { tempo: 40 }),
    ]
    const { bars: played } = playOut({ notes: [], bars }, [0, 1, 2, 1, 2, 3])
    expect(played.map(({ tempo }) => tempo)).toEqual([
      120, 120, 60, 120, 60, 40,
    ])
    const clock = pieceClock(played)
    // 2 s a bar at 120; bar 2 half at 60, half at 40: 2 + 3 s.
    expect([1, 2, 3, 4, 5].map((at) => Math.round(clock(at)))).toEqual([
      2000, 4000, 9000, 11_000, 16_000,
    ])
  })

  it('takes no tempo along from an ending passed over', () => {
    const bars = [four(0), four(1, { tempo: 50 }), four(2, { tempo: 50 })]
    const { bars: played } = playOut({ notes: [], bars }, [0, 1, 0, 2])
    expect(played.map(({ tempo }) => tempo)).toEqual([120, 50, 120, 120])
    const marked = [four(0), four(1, { tempo: 50 }), four(2, { tempo: 90 })]
    expect(
      playOut({ notes: [], bars: marked }, [0, 1, 0, 2]).bars.at(-1)?.tempo,
    ).toBe(90)
  })

  it('has a file without tempos go at one', () => {
    const bars = [0, 1].map((at) => four(at, { tempo: 0 }))
    const { bars: played } = playOut({ notes: [], bars }, [0, 1, 0, 1])
    expect(pieceClock(played)(4)).toBeCloseTo(12_000)
  })

  it('keeps the beats where a pickup is repeated', () => {
    // A quarter, a bar, and three quarters that lead back into the quarter.
    const bars = [
      four(0, { length: 0.25 }),
      four(0.25),
      four(1.25, { length: 0.75 }),
      four(2),
    ]
    const { bars: played } = playOut({ notes: [], bars }, [0, 1, 2, 0, 1, 2, 3])
    expect(played.map(({ at }) => at)).toEqual([
      0, 0.25, 1.25, 2, 2.25, 3.25, 4,
    ])
    const counts = played.flatMap((_, i) =>
      barBeats(played, i).map(({ count }) => count),
    )
    expect(counts.join('')).toBe(
      '4' + '1234' + '123' + '4' + '1234' + '123' + '1234',
    )
  })

  it('strikes a note again that was tied into the repeat', () => {
    const notes = [
      written({ at: 0.75, midi: 60, length: 0.75 }),
      written({ at: 1, midi: 60, length: 0.75, kind: 'tied' }),
      written({ at: 1.75, midi: 64, length: 0.5 }),
      written({ at: 2, midi: 64, length: 0.5, kind: 'tied' }),
    ]
    const bars = BARS.slice(0, 3)
    const piece = playOut({ notes, bars }, [0, 1, 1, 2])
    expect(
      piece.notes.map(({ at, kind, length }) => [at, kind, length]),
    ).toEqual([
      [0.75, 'note', 0.75],
      [1, 'tied', 0.75],
      // Tied to a bar that doesn't come yet, it stops at the bar line.
      [1.75, 'note', 0.25],
      [2, 'note', 0.5],
      [2.75, 'note', 0.5],
      [3, 'tied', 0.5],
    ])
  })

  describe('a note tied into the second ending', () => {
    // 3/4: 0 pickup G4 |: 1 C5 | 2 D5 E5~ |1. ~E5 G4 :|2. ~E5 (dotted half) |,
    // as engrave reads it: bar 2's tie goes to the first ending only, and the
    // second's E5 is a tie with no start.
    const three = (at: number, length = 0.75): WrittenBar => ({
      ...four(at, { meter: { beats: 3, unit: 4 } }),
      length,
    })
    const bars = [
      three(0, 0.25),
      three(0.25),
      three(1),
      three(1.75),
      three(2.5),
    ]
    const notes = (tiedIn: boolean) => [
      written({ bar: 0, at: 0, midi: 67 }),
      written({ bar: 1, at: 0.25, midi: 72, length: 0.75 }),
      written({ bar: 2, at: 1, midi: 74, length: 0.5 }),
      written({ bar: 2, at: 1.5, midi: 76, length: 0.75 }),
      written({ bar: 3, at: 1.75, midi: 76, length: 0.75, kind: 'tied' }),
      written({ bar: 3, at: 2.25, midi: 67 }),
      written({
        bar: 4,
        at: 2.5,
        midi: 76,
        length: 0.75,
        ...(tiedIn && { tiedIn }),
      }),
    ]
    const order = [0, 1, 2, 3, 1, 2, 4]
    const ending = (tiedIn: boolean) =>
      playOut({ notes: notes(tiedIn), bars }, order)
        .notes.filter(({ bar }) => bar >= 5)
        .map(({ bar, kind, length }) => [bar, kind, length])

    it('holds on from the bar before the first, with no second press', () => {
      expect(ending(true)).toEqual([
        [5, 'note', 0.5],
        // Struck in bar 2, the E5 lasts to the end of the second ending.
        [5, 'note', 1],
        [6, 'tied', 0.75],
      ])
    })

    it('is struck where the page has no tie into it', () => {
      expect(ending(false)).toEqual([
        [5, 'note', 0.5],
        [5, 'note', 0.75],
        [6, 'note', 0.75],
      ])
    })

    it('is struck going down the page', () => {
      const piece = playOut({ notes: notes(true), bars }, [0, 1, 2, 3, 4])
      expect(piece.notes.at(-1)?.kind).toBe('note')
    })
  })
})

describe('playOut, a tempo marked again', () => {
  // 1 at 120 | 2 segno | 3 To Coda | 4 at 80, D.S. al Coda | 5 the coda, at 80
  const bars = (coda: Partial<WrittenBar>) => [
    four(0, { tempo: 120, marked: true }),
    four(1, { tempo: 120 }),
    four(2, { tempo: 120 }),
    four(3, { tempo: 80, marked: true }),
    four(4, { tempo: 80, ...coda }),
  ]
  const codaAt = (coda: Partial<WrittenBar>) =>
    playOut({ notes: [], bars: bars(coda) }, [0, 1, 2, 3, 1, 2, 4]).bars.at(-1)
      ?.tempo

  it('is the coda’s own, though the bar above it has the same', () => {
    expect(codaAt({ marked: true })).toBe(80)
  })

  it('goes on as it was into a coda without a mark', () => {
    expect(codaAt({})).toBe(120)
  })
})

describe('barsShown', () => {
  const shown = (now: number) => {
    const { bars } = playOut({ notes: [], bars: BARS }, ENDINGS)
    const is = barsShown({ bars, order: ENDINGS }, now)
    return ENDINGS.map((_, i) => i).filter(is)
  }

  it('starts afresh from the bar gone back to', () => {
    expect(shown(3)).toEqual([0, 1, 2, 3])
    expect(shown(4)).toEqual([0, 4])
    // The first ending stays as it was: not played this time.
    expect(shown(6)).toEqual([0, 4, 5, 6])
    expect(shown(Infinity)).toEqual([0, 4, 5, 6, 7])
  })
})

describe('jumpAhead', () => {
  const played = playOut({ notes: [], bars: BARS }, ENDINGS)
  const ahead = (now: number, ...rests: number[]) =>
    jumpAhead(played, now, (bar) => !rests.includes(bar))

  it('is where a repeat goes back to, and an ending on to', () => {
    const all = ENDINGS.map((_, i) => ahead(i))
    expect(all).toEqual([null, null, null, 4, null, 6, null, null])
  })

  it('looks past bars with nothing to play', () => {
    expect(ahead(2, 3)).toBe(4)
    expect(ahead(2)).toBeNull()
  })

  it('sees a bar that is its own repeat', () => {
    const { bars, order } = playOut({ notes: [], bars: BARS }, [0, 1, 1, 2])
    expect(jumpAhead({ bars, order }, 1, () => true)).toBe(2)
  })

  it('is the start of a loop from its end, and nothing on a plain page', () => {
    const page = { bars: BARS, order: null }
    const loop = { from: 1, to: 3 }
    expect(jumpAhead(page, 3, () => true, loop)).toBe(1)
    expect(jumpAhead(page, 2, () => true, loop)).toBeNull()
    expect(jumpAhead(page, 2, (bar) => bar !== 3, loop)).toBe(1)
    expect(jumpAhead(page, 5, () => true)).toBeNull()
  })
})

describe('writtenPasses', () => {
  const by = (...passes: [number, number, boolean][]) =>
    writtenPasses(
      passes.map(([bar, slips, through]) => ({ bar, slips, through })),
      { order: ENDINGS },
    )

  it('takes a bar that came twice as one pass, wrong if it ever was', () => {
    expect(by([1, 0, true], [4, 0, true])).toEqual([
      { bar: 1, slips: 0, through: true },
    ])
    expect(by([1, 1, true], [4, 2, true])).toEqual([
      { bar: 1, slips: 3, through: true },
    ])
  })

  it('counts one played to its end once, whatever became of the other', () => {
    expect(by([2, 0, true], [5, 0, false])).toEqual([
      { bar: 2, slips: 0, through: true },
    ])
  })
})
