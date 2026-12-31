import { describe, expect, it } from 'vitest'
import type { BarRange } from './choices'
import { fitLoop, fromBar, inLoop, loopEnds, loopStarts } from './loop'
import { written } from './testing'
import type { WrittenBar } from './written'

const BARS: WrittenBar[] = [0, 1, 2].map((at) => ({
  ...{ at, tempo: 60, fifths: 0, length: 1 },
  meter: { beats: 4, unit: 4 },
}))
// Quarters, but the second bar begins with a rest. With them a tie's later half
// and a grace note, which are no places of their own.
const NOTES = [
  ...[0, 0.25, 0.5, 0.75, 1.25, 1.5, 1.75, 2, 2.5].map((at, i) =>
    written({ at, midi: 60 + i }),
  ),
  written({ at: 0.75, midi: 43, staff: 1 }),
  written({ at: 0.625, midi: 48, kind: 'tied' }),
  written({ at: 1.5, midi: 71, kind: 'grace' }),
]
const names = (loops: readonly BarRange[], end: 'start' | 'end') =>
  loops.map((loop) => {
    const bar = end === 'start' ? loop.from : loop.to
    const place = loop[end]
    return place === undefined ? `${bar}` : `${bar}+${place}`
  })

describe('inLoop', () => {
  it('has the first note, and not the one it is over at', () => {
    const loop = { from: 0, start: 0.75, to: 2, end: 0.5 }
    const kept = NOTES.filter((note) => inLoop(note, loop, BARS))
    expect(new Set(kept.map(({ at }) => at))).toEqual(
      new Set([0.75, 1.25, 1.5, 1.75, 2]),
    )
  })

  it('finds a triplet though thirds don’t add up', () => {
    const at = 1 / 12 + 1 / 12 + 1 / 12 + 1 / 12
    const loop = { from: 0, start: 1 / 3, to: 0 }
    expect(inLoop({ bar: 0, at }, loop, BARS)).toBe(true)
    expect(inLoop({ bar: 0, at }, { from: 0, to: 0, end: 1 / 3 }, BARS)).toBe(
      false,
    )
  })
})

describe('where an end can go', () => {
  it('is every bar line and note that leaves something to play', () => {
    const loop = { from: 1, to: 1 }
    expect(names(loopStarts(NOTES, BARS, loop), 'start')).toEqual([
      ...['0', '0+0.25', '0+0.5', '0+0.75'],
      ...['1', '1+0.25', '1+0.5', '1+0.75'],
    ])
    // Not before the first note, which comes after a rest.
    expect(names(loopEnds(NOTES, BARS, loop), 'end')).toEqual([
      ...['1+0.5', '1+0.75', '1'],
      ...['2+0.5', '2'],
    ])
  })

  it('keeps the other end', () => {
    const loop = { from: 0, start: 0.75, to: 1, end: 0.5 }
    const starts = loopStarts(NOTES, BARS, loop)
    expect(starts.every(({ to, end }) => to === 1 && end === 0.5)).toBe(true)
    expect(names(starts, 'start').at(-1)).toBe('1+0.25')
    const ends = loopEnds(NOTES, BARS, loop)
    expect(ends.every(({ from, start }) => from === 0 && start === 0.75)).toBe(
      true,
    )
    expect(names(ends, 'end')[0]).toBe('0')
  })
})

it('has no start left from a later bar on', () => {
  const loop = { from: 0, start: 0.75, to: 2, end: 0.5 }
  expect(fromBar(loop, 0)).toBe(loop)
  expect(fromBar(loop, 2)).toEqual({ from: 2, to: 2, end: 0.5 })
})

it('leaves out an end that a new file has no room for', () => {
  const short = BARS.map((bar) => ({ ...bar, length: 0.5 }))
  const loop = { from: 0, start: 0.75, to: 2, end: 0.25 }
  expect(fitLoop(loop, BARS)).toBe(loop)
  expect(fitLoop(loop, short)).toEqual({ from: 0, to: 2, end: 0.25 })
})
