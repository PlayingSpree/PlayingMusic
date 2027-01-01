import { describe, expect, it } from 'vitest'
import { BeatFollower } from '../beat'
import {
  LEAST_REACH_MS,
  ON_BEAT_MS,
  OUT_OF_TIME_MS,
  ROLL_MS,
} from '../tolerances'
import { timePiece } from './inTime'
import { keyRange } from './keyboards'
import { afterPass, beatPasses } from './marks'
import { pieceSpots } from './spots'
import { written } from './testing'
import type { WrittenBar } from './written'

const RANGE = keyRange(49)
const FOUR = { beats: 4, unit: 4 }
const bar = (at: number, tempo = 60): WrittenBar => ({
  ...{ at, tempo, fifths: 0, length: 1, meter: FOUR },
})
const BARS = [0, 1, 2, 3].map((at) => bar(at))

type Notes = Parameters<typeof written>[0][]

function setup(notes: Notes, speed = 1, bars = BARS) {
  const spots = pieceSpots(notes.map(written), RANGE)
  const range = { from: 0, to: bars.length - 1 }
  const timed = timePiece({ spots, app: [], bars, range, speed })
  const follower = new BeatFollower(timed.spots, 0, new Set(), {
    outOfTimeMs: OUT_OF_TIME_MS,
  })
  const press = (at: number, ...keys: number[]) => {
    for (const key of keys) {
      follower.onHeld(new Set([key]), at)
      follower.onHeld(new Set(), at)
    }
  }
  const slips = (over = true) => {
    if (over) follower.onTime(timed.endMs + 5000)
    const { state, pressedAt } = follower
    const passes = beatPasses(spots, state, {
      wrong: (i) => follower.slippedAt(i),
      lastPlayed: timed.spots.findLastIndex(
        ({ atMs, reachMs = 0 }) => atMs - reachMs <= pressedAt,
      ),
      over,
    })
    return Object.fromEntries(
      afterPass([], passes).map((mark) => [mark.bar, mark.slips]),
    )
  }
  return { timed, follower, press, slips }
}

const QUARTERS = [60, 62, 64, 65, 67, 69, 71, 72].map((midi, i) => ({
  at: i / 4,
  midi,
}))

describe('a note in time', () => {
  it('counts just inside the tolerance, either way, and not just outside', () => {
    const at = (off: number) => {
      const { press, slips } = setup(QUARTERS.slice(0, 4), 1, BARS.slice(0, 1))
      QUARTERS.slice(0, 4).forEach(({ midi }, i) =>
        press(i * 1000 + (i === 2 ? off : 0), midi),
      )
      return slips()[0]
    }
    expect(at(ON_BEAT_MS)).toBe(0)
    expect(at(-ON_BEAT_MS)).toBe(0)
    expect(at(ON_BEAT_MS + 1)).toBe(1)
    expect(at(-ON_BEAT_MS - 1)).toBe(1)
  })

  it('has less room between fast neighbours, but never too little', () => {
    const reach = (notes: Notes, speed = 1) =>
      setup(notes, speed).timed.spots.map(({ reachMs }) => reachMs)
    const sixteenths = [60, 62, 64].map((midi, i) => ({ at: i / 16, midi }))
    // A sixteenth is 250 ms here, so 125 on each side.
    expect(reach([...sixteenths, { at: 0.5, midi: 72 }])).toEqual([
      125, 125, 125, 200,
    ])
    expect(reach(sixteenths, 0.6)).toEqual([200, 200, 200])
    const trill = [60, 62, 64].map((midi, i) => ({ at: i / 64, midi }))
    expect(reach(trill)).toEqual([1, 1, 1].map(() => LEAST_REACH_MS))
  })

  it('is one slip in its own bar when it comes late, not two', () => {
    const { press, slips } = setup(QUARTERS)
    QUARTERS.forEach(({ midi }, i) =>
      // The last of the first bar, nearer to the first of the next.
      press(i * 1000 + (i === 3 ? 600 : 0), midi),
    )
    expect(slips()).toMatchObject({ 0: 1, 1: 0 })
  })
})

describe('a loop without a count-in', () => {
  const loop = (notes: Notes, from = 0, countsIn = false) => {
    const spots = pieceSpots(notes.map(written), RANGE)
    return timePiece({
      spots: spots.filter(({ bar }) => bar >= from),
      app: [],
      bars: BARS,
      range: { from, to: 1 },
      speed: 1,
      around: { from: 0, spots },
      countsIn,
      follows: !countsIn,
    })
  }

  it('is over when its first note may come again', () => {
    expect(loop(QUARTERS)).toMatchObject({ endMs: 8000, overMs: 7800 })
    // Not before the end where that note is later in its bar.
    expect(loop(QUARTERS.slice(1)).overMs).toBe(8000)
  })

  it('shares the time between its last note and its first', () => {
    const timed = loop([...QUARTERS, { at: 2 - 1 / 16, midi: 74 }])
    expect(timed.spots[0]?.reachMs).toBe(125)
    expect(timed.spots.at(-1)?.reachMs).toBe(125)
    expect(timed.overMs).toBe(7875)
  })

  it('gives its first note all its time when it is counted in', () => {
    const notes = [...QUARTERS, { at: 2 - 1 / 16, midi: 74 }]
    expect(loop(notes, 0, true).spots[0]?.reachMs).toBe(ON_BEAT_MS)
  })

  it('goes back to its first bar from a pass that began later', () => {
    const timed = loop([...QUARTERS, { at: 2 - 1 / 16, midi: 74 }], 1)
    expect(timed.endMs).toBe(4000)
    expect(timed.overMs).toBe(3875)
    // Nothing comes before that pass.
    expect(timed.spots[0]?.reachMs).toBe(ON_BEAT_MS)
  })
})

describe('a mistake at a bar line', () => {
  // The fourth note ends the first bar, and the next bar begins with `next`.
  const across = (next: number) => {
    const notes = [60, 62, 64, 65, next, 69, 71, 72].map((midi, i) => ({
      at: i / 4,
      midi,
    }))
    const { press, slips } = setup(notes, 1, BARS.slice(0, 2))
    return (fourth: number, at: number) => {
      const all = notes.map(({ midi }, i) => [i * 1000, midi] as const)
      const played = all.map((each, i) =>
        i === 3 ? ([at, fourth] as const) : each,
      )
      for (const [when, midi] of played.toSorted(([a], [b]) => a - b)) {
        press(when, midi)
      }
      return slips()
    }
  }

  it('is the late note’s, not of the same note coming up', () => {
    expect(across(65)(65, 3000 + 600)).toEqual({ 0: 1, 1: 0 })
    // On time for the next one, which is then played as well.
    expect(across(65)(65, 3000 + 850)).toEqual({ 0: 1, 1: 0 })
  })

  it('is where the wrong key was played, though the next bar has it', () => {
    expect(across(67)(67, 3000)).toEqual({ 0: 1, 1: 0 })
  })
})

describe('what marks a bar', () => {
  it('is a note that goes by, or a wrong key', () => {
    const { press, slips } = setup(QUARTERS)
    QUARTERS.forEach(({ midi }, i) => {
      if (i !== 1) press(i * 1000, midi)
      if (i === 5) press(i * 1000 + 300, 61)
    })
    expect(slips()).toMatchObject({ 0: 1, 1: 1 })
  })

  it('takes who was lost back in anywhere', () => {
    const { press, slips } = setup(QUARTERS)
    press(0, 60)
    QUARTERS.forEach(({ midi }, i) => i >= 5 && press(i * 1000, midi))
    expect(slips()).toMatchObject({ 0: 3, 1: 1 })
  })

  it('is nothing for who has stopped playing', () => {
    const long = QUARTERS.concat(QUARTERS.map((n) => ({ ...n, at: n.at + 2 })))
    const { press, slips, follower } = setup(long)
    QUARTERS.slice(0, 4).forEach(({ midi }, i) => press(i * 1000, midi))
    follower.onTime(7500)
    expect(slips(false)).toEqual({ 0: 0 })
    expect(slips()).toEqual({ 0: 0 })
  })

  it('is the last note left out, when the rest was played', () => {
    const { press, slips } = setup(QUARTERS, 1, BARS.slice(0, 2))
    QUARTERS.slice(0, 7).forEach(({ midi }, i) => press(i * 1000, midi))
    expect(slips(false)).toEqual({ 0: 0 })
    expect(slips()).toEqual({ 0: 0, 1: 1 })
  })

  it('is no grace note or trill', () => {
    const { press, slips } = setup([
      { at: 0, midi: 60 },
      { at: 0.25, midi: 65, kind: 'grace' },
      { at: 0.25, midi: 64 },
      { at: 0.5, midi: 67, length: 0.5, ornament: 'trill' },
    ])
    press(0, 60)
    press(920, 65)
    press(1000, 64)
    for (let i = 0; i < 12; i++) press(2000 + i * 150, i % 2 ? 69 : 67)
    expect(slips()).toMatchObject({ 0: 0 })
  })
})

describe('a rolled chord', () => {
  const chord = [43, 50, 59].map((midi) => ({ at: 0.25, midi, staff: 1 }))
  const roll = (times: number[], after = 0.75) => {
    const notes = [{ at: 0, midi: 60 }, ...chord, { at: after, midi: 62 }]
    const { press, slips } = setup(notes, 1, BARS.slice(0, 1))
    press(0, 60)
    times.forEach((at, i) => press(at, chord[i]?.midi ?? 0))
    press(after * 4000, 62)
    return slips()[0]
  }

  it('is judged by its first note', () => {
    expect(roll([1000, 1400, 1900])).toBe(0)
    expect(roll([1150, 1500, 1900])).toBe(0)
    expect(roll([1250, 1300, 1350])).toBe(1)
  })

  it('has to be there in the end', () => {
    expect(roll([1000, 1400])).toBe(1)
    expect(roll([1000, 1400, 1000 + ROLL_MS + 1])).toBe(1)
    // The next note is the end of it.
    expect(roll([1000, 1200, 1700], 0.375)).toBe(1)
  })
})

describe('timePiece', () => {
  it('counts in at the tempo it goes on in, and stops at the end', () => {
    const bars = [bar(0, 60), bar(1, 120)]
    const spots = pieceSpots([written({ at: 1, midi: 60 })], RANGE)
    const timed = timePiece({
      spots,
      app: [written({ at: 1.5, midi: 91, length: 1 })],
      bars,
      range: { from: 1, to: 1 },
      speed: 0.5,
    })
    expect(timed.countIn.map(({ atMs }) => atMs)).toEqual([
      -4000, -3000, -2000, -1000,
    ])
    expect(timed.endMs).toBe(4000)
    expect(timed.sound).toMatchObject([{ midi: 91, atMs: 2000 }])
    expect(timed.sound[0]?.durationMs).toBe(2000)
  })
})
