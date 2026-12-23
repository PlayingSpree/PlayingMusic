import { describe, expect, it } from 'vitest'
import { PieceFollower } from './follow'
import { keyRange } from './keyboards'
import {
  afterPass,
  barMap,
  barPasses,
  hasSlips,
  worstBars,
  type BarMark,
} from './marks'
import { pieceSpots } from './spots'
import { written } from './testing'

// Three bars, two notes each; the fourth is a rest and the fifth has one.
const NOTES = [
  { at: 0, midi: 60 },
  { at: 0.5, midi: 62 },
  { at: 1, midi: 64 },
  { at: 1.5, midi: 65 },
  { at: 2, midi: 67 },
  { at: 2.5, midi: 69 },
  { at: 4, midi: 71 },
]
const RESTING = [3]
const WRONG = 61

// Plays the keys one after another, `gap` ms apart, and marks what came of it.
function pass(before: readonly BarMark[], keys: number[], gap = 300) {
  const spots = pieceSpots(NOTES.map(written), keyRange(49))
  const follower = new PieceFollower(spots)
  keys.forEach((key, i) => {
    follower.onHeld(new Set([key]), 1000 + i * gap)
    follower.onHeld(new Set(), 1000 + i * gap + 1)
  })
  return afterPass(before, barPasses(spots, follower.state, RESTING))
}
const CLEAN = NOTES.map(({ midi }) => midi)
const at = (marks: readonly BarMark[], bar: number) =>
  marks.find((mark) => mark.bar === bar)

describe('marks', () => {
  it('puts one on a bar however many of its notes go wrong, with a count', () => {
    const marks = pass([], [60, WRONG, WRONG, 62, WRONG, 64, 65])
    expect(marks).toEqual([
      { bar: 0, slips: 1, clean: 0 },
      { bar: 1, slips: 1, clean: 0 },
    ])
    expect(at(pass([], [WRONG, 60, WRONG, 62]), 0)?.slips).toBe(2)
  })

  it('has one from the moment of the slip', () => {
    expect(pass([], [60, 62, WRONG])).toEqual([
      { bar: 0, slips: 0, clean: 0 },
      { bar: 1, slips: 1, clean: 0 },
    ])
  })

  it('says nothing of a bar not played to its end', () => {
    expect(pass([], [60])).toEqual([])
    const half: BarMark[] = [{ bar: 0, slips: 2, clean: 1 }]
    expect(pass(half, [60])).toEqual(half)
  })

  it('counts a bar of rests as played once it is behind', () => {
    expect(pass([], CLEAN.slice(0, 5)).map(({ bar }) => bar)).toEqual([0, 1])
    expect(pass([], CLEAN)).toEqual(
      [0, 1, 2, 3, 4].map((bar) => ({ bar, slips: 0, clean: 0 })),
    )
  })

  it('goes after three clean passes in a row', () => {
    let marks = pass([], [60, 62, WRONG, 64, 65, 67])
    marks = pass(marks, CLEAN)
    marks = pass(marks, CLEAN)
    expect(at(marks, 1)).toEqual({ bar: 1, slips: 1, clean: 2 })
    expect(at(pass(marks, CLEAN), 1)).toEqual({ bar: 1, slips: 0, clean: 0 })
  })

  it('starts the count again at a slip', () => {
    let marks: BarMark[] = [{ bar: 1, slips: 1, clean: 2 }]
    marks = pass(marks, [60, 62, 64, WRONG, 65, 67])
    expect(at(marks, 1)).toEqual({ bar: 1, slips: 2, clean: 0 })
    marks = pass(pass(marks, CLEAN), CLEAN)
    expect(at(marks, 1)?.slips).toBe(2)
    expect(at(pass(marks, CLEAN), 1)?.slips).toBe(0)
  })

  it('takes a clean pass back for a key brushed along with its last note', () => {
    const before: BarMark[] = [{ bar: 0, slips: 1, clean: 2 }]
    const spots = pieceSpots(NOTES.map(written), keyRange(49))
    const follower = new PieceFollower(spots)
    const now = () => afterPass(before, barPasses(spots, follower.state))
    follower.onHeld(new Set([60]), 1000)
    follower.onHeld(new Set([62]), 1500)
    expect(at(now(), 0)?.slips).toBe(0)
    follower.onHeld(new Set([62, WRONG]), 1530)
    expect(now()).toEqual([{ bar: 0, slips: 2, clean: 0 }])
  })
})

describe('the bar map', () => {
  it('has a cell for every written bar', () => {
    const marks = [
      { bar: 0, slips: 0, clean: 0 },
      { bar: 2, slips: 3, clean: 1 },
    ]
    expect(barMap(4, marks)).toEqual([
      { state: 'clean', slips: 0 },
      { state: 'new', slips: 0 },
      { state: 'slipped', slips: 3 },
      { state: 'new', slips: 0 },
    ])
  })
})

describe('worstBars', () => {
  const marks = (slips: number[]) =>
    slips.map((n, bar) => ({ bar, slips: n, clean: 0 }))

  it('finds the neighbours with the most slips', () => {
    expect(worstBars(marks([3, 0, 2, 2, 0, 1]))).toEqual({ from: 2, to: 3 })
    expect(worstBars(marks([5, 0, 2, 2]))).toEqual({ from: 0, to: 0 })
    expect(worstBars(marks([1, 0, 1]))).toEqual({ from: 0, to: 0 })
  })

  it('keeps to the worst few of a long stretch', () => {
    expect(worstBars(marks([1, 1, 1, 4, 1, 1, 3]))).toEqual({ from: 3, to: 6 })
  })

  it('has none without a slip, or without one these hands can play', () => {
    expect(worstBars(marks([0, 0]))).toBeNull()
    expect(worstBars([])).toBeNull()
    expect(worstBars(marks([4, 0, 1]), (bar) => bar > 0)).toEqual({
      from: 2,
      to: 2,
    })
  })

  it('knows when a loop has none left', () => {
    const left = marks([1, 0, 0, 2])
    expect(hasSlips(left, { from: 1, to: 2 })).toBe(false)
    expect(hasSlips(left, { from: 2, to: 3 })).toBe(true)
    expect(hasSlips(left, { from: 2, to: 3 }, (bar) => bar < 3)).toBe(false)
  })
})
