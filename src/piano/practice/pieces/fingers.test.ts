import { describe, expect, it } from 'vitest'
import {
  besideNote,
  fingerNoteFor,
  fingerNotes,
  fingersToDraw,
  keepFingers,
  keepInPart,
  noteCount,
  shownFinger,
  tidyFingers,
  withFinger,
  type Finger,
  type FingerNumber,
} from './fingers'
import { written } from './testing'
import type { WrittenNote, WrittenPiece } from './written'

const barsOf = (count: number) =>
  Array.from({ length: count }, (_, at) => ({ at, tempo: 0, fifths: 0 }))

const page = (notes: WrittenNote[], bars = 4) => ({
  notes,
  bars: barsOf(bars),
})

// Each bar a tune of quarters from its first note up in the right hand, and one
// note in the left.
const tune = (...starts: number[]) =>
  page(
    starts.flatMap((midi, bar) => [
      ...[0, 1, 2, 3].map((i) =>
        written({ at: bar + i / 4, midi: midi + 2 * i }),
      ),
      written({ at: bar, midi: midi - 24, staff: 1 }),
    ]),
    starts.length,
  )

const everywhere = (piece: ReturnType<typeof page>, finger: Finger = 1) =>
  piece.notes.reduce<FingerNumber[]>(
    (numbers, note) => withFinger(numbers, piece.bars, note, finger),
    [],
  )

describe('the order numbers are put in', () => {
  const chord = [64, 60, 67].map((midi) => written({ at: 0, midi }))
  const second = written({ at: 0.5, midi: 72 })
  const low = [0.25, 1].map((at) => written({ at, midi: 40, staff: 1 }))
  const others = [
    written({ at: 0.25, midi: 71, kind: 'grace' }),
    written({ at: 0.25, midi: 67, kind: 'tied' }),
  ]
  const among = fingerNotes([second, ...low, ...others, ...chord])

  it('goes up a chord and on to the next note of the hand', () => {
    const walked: number[] = []
    let note: WrittenNote | null = fingerNoteFor(among, chord[1]!)
    while (note !== null) {
      walked.push(note.midi)
      note = besideNote(among, note, 1)
    }
    // Past the rest, the grace note and the one tied over.
    expect(walked).toEqual([60, 64, 67, 72])
    expect(besideNote(among, second, -1)?.midi).toBe(67)
  })

  it('ends at the first and last note, and keeps to its hand', () => {
    expect(besideNote(among, chord[1]!, -1)).toBeNull()
    expect(besideNote(among, second, 1)).toBeNull()
    expect(besideNote(among, low[0]!, 1)).toBe(low[1])
    expect(besideNote(among, low[0]!, -1)).toBeNull()
  })

  it('has no place for grace notes and ties', () => {
    for (const note of others) expect(fingerNoteFor(among, note)).toBeNull()
  })

  it('takes a key in two voices once, where the file has its number', () => {
    const plain = written({ at: 0, midi: 60 })
    const numbered = written({ at: 0, midi: 60, finger: '1' })
    const one = fingerNotes([plain, numbered])
    expect(one).toEqual([numbered])
    expect(fingerNoteFor(one, plain)).toBe(numbered)
  })

  it('counts the notes of a hand in the bar, a chord as one', () => {
    expect(chord.map((note) => noteCount(among, note))).toEqual([1, 1, 1])
    expect(noteCount(among, second)).toBe(2)
    expect(low.map((note) => noteCount(among, note))).toEqual([1, 1])
  })
})

describe('a number', () => {
  const plain = written({ at: 1.25, midi: 60 })
  const numbered = written({ at: 1.5, midi: 62, finger: '4' })
  const { notes, bars } = page([plain, numbered])

  it('is put at a note, replaced and taken away', () => {
    const one = withFinger([], bars, plain, 2)
    expect(one).toEqual([
      { bar: 1, at: 0.25, hand: 'right', midi: 60, finger: 2 },
    ])
    expect(shownFinger(one, bars, plain)).toBe('2')
    const other = withFinger(one, bars, plain, 3)
    expect(other).toMatchObject([{ finger: 3 }])
    expect(withFinger(other, bars, plain, null)).toEqual([])
  })

  it('wins over the file’s, and taking it away hides that', () => {
    expect(shownFinger([], bars, numbered)).toBe('4')
    const own = withFinger([], bars, numbered, 1)
    expect(shownFinger(own, bars, numbered)).toBe('1')
    const none = withFinger(own, bars, numbered, null)
    expect(none).toMatchObject([{ midi: 62, finger: null }])
    expect(shownFinger(none, bars, numbered)).toBeNull()
  })

  it('is drawn at its note alone', () => {
    const numbers = withFinger([], bars, numbered, null)
    const both = withFinger(numbers, bars, plain, 5)
    expect([...fingersToDraw(both, { notes, bars })]).toEqual([
      [plain, 5],
      [numbered, null],
    ])
    expect(fingersToDraw([], { notes, bars }).size).toBe(0)
  })

  it('is drawn once for a key in two voices', () => {
    const twin = written({ at: 1.5, midi: 62 })
    const two = { notes: [twin, numbered], bars }
    const numbers = withFinger([], bars, numbered, 2)
    expect([...fingersToDraw(numbers, two)]).toEqual([
      [twin, null],
      [numbered, 2],
    ])
  })

  it('is found again at a third of a beat', () => {
    const triplet = written({ at: 3 + 1 / 12, midi: 60 })
    const numbers = withFinger([], bars, triplet, 2)
    // As another file’s sums may have it.
    const again = { ...triplet, at: 3 + 0.25 - 1 / 6 }
    expect(shownFinger(numbers, bars, again)).toBe('2')
  })

  it('is there once, in the order of the page', () => {
    const [a, b] = everywhere(tune(60, 72)).slice(-2)
    expect(tidyFingers([b!, a!, { ...b!, finger: 5 }])).toEqual([
      a,
      { ...b, finger: 5 },
    ])
  })
})

describe('a new file', () => {
  const starts = [60, 65, 70, 75]
  const before = tune(...starts)
  const numbers = everywhere(before)
  const all = numbers.length

  const kept = (after: ReturnType<typeof page>) =>
    keepFingers(numbers, before, after)

  it('that is the same keeps every number', () => {
    expect(kept(before)).toEqual({ fingers: numbers, kept: all, of: all })
  })

  it('with a note changed loses that one', () => {
    const [first, ...rest] = before.notes
    const after = { ...before, notes: [{ ...first!, midi: 61 }, ...rest] }
    expect(kept(after)).toMatchObject({ kept: all - 1, of: all })
  })

  it('with a note in the other hand, or later, loses it too', () => {
    const [first, ...rest] = before.notes
    for (const change of [{ staff: 1 }, { at: 0.125 }]) {
      const after = { ...before, notes: [{ ...first!, ...change }, ...rest] }
      expect(kept(after).kept).toBe(all - 1)
    }
  })

  it.each([
    ['front', [50, 60, 65, 70, 75], [1, 2, 3, 4]],
    ['middle', [60, 65, 50, 70, 75], [0, 1, 3, 4]],
    ['end', [60, 65, 70, 75, 50], [0, 1, 2, 3]],
  ])('with a bar put in at the %s keeps them all', (_, after, bars) => {
    const { fingers, ...count } = kept(tune(...after))
    expect(count).toEqual({ kept: all, of: all })
    expect([...new Set(fingers.map(({ bar }) => bar))]).toEqual(bars)
  })

  it('with bars put in at two places keeps those between', () => {
    expect(kept(tune(50, 60, 65, 52, 70, 75)).kept).toBe(all)
  })

  it('with a bar taken out loses that bar’s', () => {
    const { fingers, ...count } = kept(tune(60, 70, 75))
    expect(count).toEqual({ kept: all - 5, of: all })
    expect(Math.max(...fingers.map(({ bar }) => bar))).toBe(2)
  })

  it('with a bar put in and a note changed loses the one', () => {
    const { notes, bars } = tune(60, 50, 65, 70, 75)
    const last = notes.at(-2)!
    const after = {
      notes: notes.map((note) => (note === last ? { ...last, midi: 1 } : note)),
      bars,
    }
    expect(kept(after)).toMatchObject({ kept: all - 1, of: all })
  })

  it('goes by the bars’ places when the old one can’t be read', () => {
    expect(keepFingers(numbers, null, before).kept).toBe(all)
    expect(keepFingers(numbers, null, tune(50, ...starts)).kept).toBe(0)
  })

  it('keeps a file’s number hidden, uncounted, while there is one', () => {
    const note = written({ at: 0, midi: 60, finger: '3' })
    const with3 = page([note])
    const hidden = withFinger([], with3.bars, note, null)
    expect(keepFingers(hidden, with3, with3)).toEqual({
      ...{ fingers: hidden, kept: 0, of: 0 },
    })
    const without = page([written({ at: 0, midi: 60 })])
    expect(keepFingers(hidden, with3, without).fingers).toEqual([])
  })

  it('has the piano where it was, or where most of them fit', () => {
    const violin = tune(90, 91, 92, 93).notes
    const duet = (piano: number): WrittenPiece => ({
      bars: before.bars,
      notes: [
        ...violin.map((note) => ({ ...note, part: 1 - piano })),
        ...before.notes.map((note) => ({ ...note, part: piano })),
      ],
      parts: [
        { name: 'A', staves: 2 },
        { name: 'B', staves: 2 },
      ],
    })
    const old = { written: duet(1), part: 1 }
    const count = (written: WrittenPiece, part: number | null) =>
      keepInPart(numbers, old, { written, part }).kept
    expect(count(duet(1), 1)).toBe(all)
    expect(count(duet(0), null)).toBe(all)
    expect(count(duet(0), 1)).toBe(0)
  })
})
