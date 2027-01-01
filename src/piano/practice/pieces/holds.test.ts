import { describe, expect, it } from 'vitest'
import { holdsIn } from './holds'
import { timePiece } from './inTime'
import { keyRange } from './keyboards'
import { playOut } from './repeats'
import { pieceSound } from './sound'
import { appPart, pieceSpots } from './spots'
import { written } from './testing'
import type { Hands } from './choices'
import type { WrittenBar } from './written'

const bar = (
  at: number,
  fermatas: [at: number, length: number][] = [],
): WrittenBar => ({
  ...{ at, tempo: 60, fifths: 0, length: 1, meter: { beats: 4, unit: 4 } },
  ...(fermatas.length > 0 && {
    fermatas: fermatas.map(([at, length]) => ({ at, length })),
  }),
})
const ALL = { start: 0, end: 2 }

describe('where the music stands still', () => {
  const places = (bars: WrittenBar[], starts: number[], player = starts) =>
    holdsIn(bars, ALL, starts, player).map(({ from, at, next, waits }) => ({
      ...{ from, at, next, waits },
    }))

  it('is once for two hands held together, when the first of them is over', () => {
    // The left hand from the middle of the bar on, the right an eighth later, with
    // a pickup after it while the left is still down.
    const bars = [
      bar(0, [
        [0.5, 0.5],
        [0.625, 0.25],
      ]),
      bar(1),
    ]
    expect(places(bars, [0, 0.5, 0.625, 0.875, 0.9375, 1])).toEqual([
      { from: 0.625, at: 0.875, next: 0.875, waits: true },
    ])
  })

  it('is at the end of a long note, with what moves under it gone by', () => {
    const bars = [bar(0, [[0, 1]]), bar(1)]
    expect(places(bars, [0, 0.25, 0.5, 0.75, 1])).toEqual([
      { from: 0.75, at: 1, next: 1, waits: true },
    ])
  })

  it('is at each of several in a row, and goes over a rest', () => {
    const bars = [
      bar(0, [
        [0, 0.25],
        [0.25, 0.25],
      ]),
      bar(1),
    ]
    expect(places(bars, [0, 0.25, 1])).toEqual([
      { from: 0, at: 0.25, next: 0.25, waits: true },
      { from: 0.25, at: 0.5, next: 1, waits: true },
    ])
  })

  it('is one over a note and the rest after it, which one key ends', () => {
    const bars = [
      bar(0, [
        [0, 0.25],
        [0.25, 0.75],
      ]),
      bar(1),
    ]
    expect(places(bars, [0, 1])).toEqual([
      { from: 0, at: 1, next: 1, waits: true },
    ])
  })

  it('waits only for a note of the player, and for none at the end', () => {
    const bars = [bar(0, [[0.75, 0.25]]), bar(1, [[1.5, 0.5]])]
    expect(places(bars, [0.75, 1, 1.5], [0.75, 1.5])).toEqual([
      { from: 0.75, at: 1, next: 1, waits: false },
      { from: 1.5, at: 2, next: null, waits: false },
    ])
  })

  it('keeps to what is being practiced', () => {
    const bars = [bar(0, [[0.75, 0.25]]), bar(1, [[1.75, 0.25]])]
    const loop = { start: 1, end: 1.875 }
    expect(holdsIn(bars, loop, [1, 1.75], [])).toMatchObject([{ at: 1.875 }])
  })

  it('comes each time where repeats are played out', () => {
    const bars = [bar(0, [[0.75, 0.25]]), bar(1)]
    const { bars: played } = playOut({ notes: [], bars }, [0, 0, 1])
    expect(played.map(({ fermatas }) => fermatas?.[0]?.at)).toEqual([
      0.75,
      1.75,
      undefined,
    ])
  })
})

// Four quarters in the right hand with the last one held, over a whole note, then
// both hands again.
const BARS = [
  bar(0, [
    [0.75, 0.25],
    [0, 1],
  ]),
  bar(1),
]
const NOTES = [
  ...[72, 74, 76, 77, 79].map((midi, i) => written({ at: i / 4, midi })),
  written({ at: 0, midi: 48, staff: 1, length: 1 }),
  written({ at: 1, midi: 50, staff: 1, length: 1 }),
]

describe('a fermata as it sounds', () => {
  it('is twice as long, and everything after it that much later', () => {
    const holds = holdsIn(BARS, ALL, [0, 0.25, 0.5, 0.75, 1])
    const sound = pieceSound(NOTES, BARS, 0, holds)
    const at = (midi: number) => sound.find((note) => note.midi === midi)
    expect(at(77)).toMatchObject({ atMs: 3000, durationMs: 2000 * 0.92 })
    expect(at(48)).toMatchObject({ atMs: 0, durationMs: 5000 * 0.92 })
    expect(at(79)?.atMs).toBe(5000)
  })

  const timed = (hands: Hands, speed = 1, to = 1) => {
    const range = keyRange(88)
    const notes = NOTES.filter(({ at }) => at < to + 1)
    return timePiece({
      spots: pieceSpots(notes, range, hands),
      app: appPart(notes, range, hands),
      bars: BARS,
      range: { from: 0, to },
      speed,
    })
  }

  it('stops the beat in time until the note after it', () => {
    const { holds, clicks, endMs } = timed('both', 0.5)
    expect(holds).toEqual([{ spot: 4, atMs: 8000, fromMs: 6000 }])
    // Neither a click for the next note, which is the player's to place.
    expect(clicks.map(({ atMs }) => atMs)).toEqual(
      [0, 1, 2, 3, 5, 6, 7].map((beat) => beat * 2000),
    )
    expect(endMs).toBe(16_000)
  })

  it('goes on by itself where the app has that note', () => {
    const bars = [bar(0, [[0.75, 0.25]]), bar(1)]
    const range = keyRange(88)
    const notes = [
      written({ at: 0.75, midi: 48, staff: 1 }),
      written({ at: 1, midi: 72 }),
      written({ at: 1.25, midi: 50, staff: 1 }),
    ]
    const { holds, spots, sound, clicks, endMs } = timePiece({
      spots: pieceSpots(notes, range, 'left'),
      app: appPart(notes, range, 'left'),
      bars,
      range: { from: 0, to: 1 },
      speed: 1,
    })
    expect(holds).toEqual([])
    expect(spots.map(({ atMs }) => atMs)).toEqual([3000, 6000])
    expect(sound[0]?.atMs).toBe(5000)
    expect(clicks.map(({ atMs }) => atMs / 1000)).toEqual([
      0, 1, 2, 3, 5, 6, 7, 8,
    ])
    expect(endMs).toBe(9000)
  })

  it('makes the end of a loop that much longer', () => {
    expect(timed('both', 1, 0).endMs).toBe(5000)
  })
})
