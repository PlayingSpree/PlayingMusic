import { describe, expect, it } from 'vitest'
import { keepPlacesInPart } from './fingers'
import { PieceFollower } from './follow'
import { keyRange } from './keyboards'
import { playOut } from './repeats'
import { pieceSpots } from './spots'
import { written } from './testing'
import {
  afterNotes,
  notePasses,
  struckTies,
  TROUBLE_SLIPS,
  troubleToShow,
  WORST_SLIPS,
  type TroubleNote,
} from './trouble'
import type { WrittenBar, WrittenNote } from './written'

const bar = (at: number): WrittenBar => ({
  at,
  tempo: 60,
  fifths: 0,
  length: 1,
})
const BARS = [0, 1].map(bar)
// A chord over two hands, then a note to each half bar.
const NOTES = [
  written({ at: 0, midi: 72 }),
  written({ at: 0, midi: 48, staff: 1 }),
  written({ at: 0.5, midi: 74 }),
  written({ at: 1, midi: 76 }),
]
const CLEAN = [[72, 48], [74], [76]]

function pass(before: readonly TroubleNote[], keys: number[][]) {
  const spots = pieceSpots(NOTES, keyRange(88))
  const follower = new PieceFollower(spots)
  keys.forEach((chord, i) => {
    follower.onHeld(new Set(chord), 1000 + i * 300)
    follower.onHeld(new Set(), 1001 + i * 300)
  })
  return afterNotes(before, notePasses(spots, follower.state), BARS)
}
const said = (trouble: readonly TroubleNote[]) =>
  trouble.map(({ midi, slips, clean }) => [midi, slips, clean])

describe('the notes in trouble', () => {
  it('have a wrong key counted at the nearest written note, by hand', () => {
    const trouble = pass([], [[50], ...CLEAN])
    expect(trouble).toEqual([
      { bar: 0, at: 0, hand: 'left', midi: 48, slips: 1, clean: 0 },
    ])
  })

  it('count once a pass, however many wrong keys it took', () => {
    expect(said(pass([], [[72, 48], [75], [73], [74], [76]]))).toEqual([
      [74, 1, 0],
    ])
  })

  it('are there from the moment of the slip, and no others', () => {
    expect(said(pass([], [[72, 48], [73]]))).toEqual([[74, 1, 0]])
    expect(pass([], CLEAN)).toEqual([])
  })

  it('are out of it after three times right in a row', () => {
    let trouble = pass([], [[50], ...CLEAN])
    trouble = pass(trouble, CLEAN)
    trouble = pass(trouble, CLEAN)
    expect(said(trouble)).toEqual([[48, 1, 2]])
    expect(pass(trouble, CLEAN)).toEqual([])
    // A slip starts the count again.
    expect(said(pass(trouble, [[50], ...CLEAN]))).toEqual([[48, 2, 0]])
  })

  it('are left alone by a pass that doesn’t reach them', () => {
    const trouble = pass([], [[72, 48], [74], [77], [76]])
    expect(pass(trouble, [[72, 48], [74]])).toEqual(trouble)
  })

  it('keep what another window has added', () => {
    const other = { bar: 1, at: 0.5, hand: 'left', midi: 40 } as const
    const saved = [{ ...other, slips: 3, clean: 0 }]
    expect(
      afterNotes([], [{ note: NOTES[2]!, slipped: true }], BARS, saved),
    ).toMatchObject([{ midi: 74 }, { midi: 40 }])
  })

  it('count once a pass for a key written in two voices', () => {
    const twice = [NOTES[0]!, { ...NOTES[0]! }]
    const passes = twice.map((note) => ({ note, slipped: true }))
    expect(said(afterNotes([], passes, BARS))).toEqual([[72, 1, 0]])
  })

  it('count once a pass in a repeated bar, wrong both times', () => {
    const piece = playOut({ notes: NOTES, bars: BARS }, [0, 0, 1])
    const passes = piece.notes
      .filter(({ midi }) => midi === 74)
      .map((note) => ({ note, slipped: true }))
    expect(passes).toHaveLength(2)
    expect(said(afterNotes([], passes, BARS))).toEqual([[74, 1, 0]])
  })

  it('are right in a repeated bar only if they were each time', () => {
    const piece = playOut({ notes: NOTES, bars: BARS }, [0, 0, 1])
    const twice = piece.notes.filter(({ midi }) => midi === 74)
    const before = said(
      afterNotes(
        [{ bar: 0, at: 0.5, hand: 'right', midi: 74, slips: 2, clean: 1 }],
        twice.map((note, i) => ({ note, slipped: i === 1 })),
        BARS,
      ),
    )
    expect(twice).toHaveLength(2)
    expect(before).toEqual([[74, 3, 0]])
  })
})

describe('what is shown of them', () => {
  const at = (slips: number): TroubleNote => ({
    ...{ bar: 0, at: 0.5, hand: 'right', midi: 74 },
    ...{ slips, clean: 2 },
  })
  const shown = (slips: number, notes: readonly WrittenNote[] = NOTES) =>
    troubleToShow([at(slips)], { notes, bars: BARS }).map(({ note, worst }) => [
      note.midi,
      worst,
    ])

  it('is nothing until they are frequent, and then the worst apart', () => {
    expect(shown(TROUBLE_SLIPS - 1)).toEqual([])
    expect(shown(TROUBLE_SLIPS)).toEqual([[74, false]])
    expect(shown(WORST_SLIPS - 1)).toEqual([[74, false]])
    expect(shown(WORST_SLIPS)).toEqual([[74, true]])
  })

  it('is one patch for a key written in two voices, and none for a tie', () => {
    const note = NOTES[2]!
    expect(shown(3, [note, { ...note }])).toHaveLength(1)
    expect(shown(3, [{ ...note, kind: 'tied' }])).toEqual([])
  })

  it('has a tie over the start of a repeat, where that is struck', () => {
    const tied = written({ at: 1, midi: 74, kind: 'tied' })
    const notes = [written({ at: 0.5, midi: 74, length: 1 }), tied]
    const page = { notes, bars: BARS }
    const trouble = [{ ...at(3), bar: 1, at: 0 }]
    const shownIn = (order: number[]) =>
      troubleToShow(trouble, page, struckTies(playOut(page, order)))
    expect(shownIn([0, 1, 1]).map(({ note }) => note)).toEqual([tied])
    expect(shownIn([0, 1])).toEqual([])
  })
})

it('goes along with its notes into a new file', () => {
  const trouble = pass([], [[50], [72, 48], [75], [74], [77], [76]])
  expect(trouble).toHaveLength(3)
  const parts = [{ name: 'Piano', staves: 2 }]
  const old = { notes: NOTES, bars: BARS, parts }
  // A bar put in ahead of them, and the last note another one.
  const notes = NOTES.map((note) => ({
    ...note,
    ...{ bar: note.bar + 1, at: note.at + 1 },
    midi: note.midi === 76 ? 77 : note.midi,
  }))
  const now = { notes, bars: [0, 1, 2].map(bar), parts }
  const kept = keepPlacesInPart(
    trouble,
    { written: old, part: 0 },
    { written: now, part: 0 },
  )
  expect(kept.map(({ bar, midi, slips }) => [bar, midi, slips])).toEqual([
    [1, 48, 1],
    [1, 74, 1],
  ])
})
