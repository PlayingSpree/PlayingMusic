import { describe, expect, it } from 'vitest'
import { BeatFollower, ON_BEAT_MS, type TimedNotes } from './beat'
import { OUT_OF_TIME_MS } from './tolerances'

const BEAT = 1000
const spots = [
  { atMs: 0, notes: [60] },
  { atMs: 1000, notes: [48, 62] },
  { atMs: 2000, notes: [64] },
  { atMs: 3000, notes: [64] },
]

// Presses each key for a moment; ends well past the last note.
function play(presses: [key: number, at: number][]) {
  const follower = new BeatFollower(spots, BEAT)
  for (const [key, at] of presses) {
    follower.onHeld(new Set([key]), at)
    follower.onHeld(new Set(), at + 1)
  }
  follower.onTime(9000)
  return follower
}

const ALL: [number, number][] = [
  [60, 0],
  [48, 1000],
  [62, 1010],
  [64, 2000],
  [64, 3000],
]

describe('BeatFollower', () => {
  it('takes notes played on their moments', () => {
    const follower = play(ALL)
    expect(follower.state.hit.size).toBe(4)
    expect(follower.state.done).toBe(true)
    expect(follower.results.every((r) => r.missing.length === 0)).toBe(true)
    expect(follower.results[1]?.offMs).toBe(10)
  })

  it('goes on past a note nobody played', () => {
    const follower = new BeatFollower(spots, BEAT)
    follower.onHeld(new Set([60]), 0)
    follower.onHeld(new Set(), 100)
    follower.onHeld(new Set([48]), 1000)
    const { position, missed, hit } = follower.onTime(2000)
    expect(position).toBe(2)
    expect([...hit]).toEqual([0])
    expect([...missed]).toEqual([1])
    expect(follower.results[1]?.missing).toEqual([62])
  })

  it('tells a late note from a missed one', () => {
    const late = play([[60, 350], ...ALL.slice(1)]).results[0]
    expect(late).toEqual({ offMs: 350, missing: [], wrong: [] })
    expect(late?.offMs).toBeGreaterThan(ON_BEAT_MS)
    const early = play([[60, -300], ...ALL.slice(1)]).results[0]
    expect(early?.offMs).toBe(-300)
    // Half a beat away and more it isn't that note any longer.
    const gone = play([[60, 700], ...ALL.slice(1)]).results
    expect(gone[0]?.missing).toEqual([60])
    expect(gone[1]?.wrong).toEqual([60])
  })

  it('keeps a wrong key with the moment it was nearest', () => {
    const { results } = play([...ALL.slice(0, 3), [65, 2050], [64, 3000]])
    expect(results[2]).toEqual({ offMs: null, missing: [64], wrong: [65] })
    expect(results[3]?.missing).toEqual([])
  })

  it('gives a repeated note one press each', () => {
    const { results } = play([...ALL.slice(0, 3), [64, 2020]])
    expect(results[2]?.missing).toEqual([])
    expect(results[3]?.missing).toEqual([64])
  })

  it('lets the count-in be played over', () => {
    const { results } = play([[72, -2500], [60, -1500], ...ALL])
    expect(results.every((r) => r.wrong.length === 0)).toBe(true)
  })

  it('stands on the first note until its moment', () => {
    const follower = new BeatFollower(spots, BEAT)
    expect(follower.onTime(-500)).toMatchObject({ position: 0, entered: -1 })
    expect(follower.onTime(0)).toMatchObject({ position: 0, entered: 0 })
  })
})

// Eighths at 100 a minute, 300 ms apart: the moments of a repeated note are both
// within reach of a key between them.
describe('BeatFollower, a repeated note', () => {
  const EIGHTHS = [
    { atMs: 0, notes: [60] },
    { atMs: 300, notes: [60] },
    { atMs: 600, notes: [62] },
  ]
  const judge = (
    presses: [key: number, at: number][],
    spots: TimedNotes[] = EIGHTHS,
    options?: { outOfTimeMs: number },
    beatMs = 600,
  ) => {
    const follower = new BeatFollower(spots, beatMs, new Set(), options)
    for (const [key, at] of presses) {
      follower.onHeld(new Set([key]), at)
      follower.onHeld(new Set(), at + 1)
    }
    follower.onTime(9000)
    return follower.results
  }
  const offs = (...args: Parameters<typeof judge>) =>
    judge(...args).map(({ offMs }) => offMs)
  const late = (by: number): [number, number][] =>
    EIGHTHS.map(({ atMs, notes: [key = 0] }) => [key, atMs + by])

  it('is each its own when played steadily a little late', () => {
    expect(offs(late(160))).toEqual([160, 160, 160])
    // With a piece's settings too.
    const inTime = { outOfTimeMs: OUT_OF_TIME_MS }
    expect(offs(late(160), EIGHTHS, inTime, 0)).toEqual([160, 160, 160])
  })

  it('is the second, on the beat, when the first was left out', () => {
    expect(
      offs([
        [60, 300],
        [62, 600],
      ]),
    ).toEqual([null, 0, 0])
    expect(
      offs([
        [60, 300 + ON_BEAT_MS],
        [62, 600],
      ]),
    ).toEqual([null, 200, 0])
  })

  it('is the second when it comes early after the first', () => {
    expect(
      offs([
        [60, 0],
        [60, 150],
        [62, 600],
      ]),
    ).toEqual([0, -150, 0])
  })

  it('is each its own in chords that share it', () => {
    const chords = [
      { atMs: 0, notes: [60, 64] },
      { atMs: 300, notes: [60, 67] },
    ]
    const presses: [number, number][] = [
      [60, 160],
      [64, 170],
      [60, 460],
      [67, 470],
    ]
    expect(judge(presses, chords)).toEqual([
      { offMs: 170, missing: [], wrong: [] },
      { offMs: 170, missing: [], wrong: [] },
    ])
  })

  it('is a rolled chord’s, though the next note is nearer', () => {
    const rolled = [
      { atMs: 0, notes: [48, 55, 60], reachMs: 150, rollEndsMs: 300 },
      { atMs: 300, notes: [60], reachMs: 150 },
    ]
    const presses: [number, number][] = [
      [48, 0],
      [55, 80],
      [60, 160],
      [60, 300],
    ]
    expect(offs(presses, rolled, undefined, 0)).toEqual([160, 0])
  })
})
