import { describe, expect, it } from 'vitest'
import { beatTicks, spotsOf } from '../../theory'
import { BeatFollower } from '../beat'
import { ScoreFollower } from '../follow'
import {
  addTallies,
  beatResult,
  EMPTY_TALLY,
  pageResult,
  paceOf,
  readingGrade,
  type ReadingTally,
} from './grade'
import { generatePage } from './page'

const tally = (patch: Partial<ReadingTally>): ReadingTally => ({
  pages: 1,
  spots: 100,
  right: 100,
  timed: 90,
  inRhythm: 90,
  beats: 32,
  ms: 40_000,
  skills: {},
  ...patch,
})
const grade = (patch: Partial<ReadingTally>) => readingGrade(tally(patch), 25)

describe('readingGrade', () => {
  it('counts notes two thirds and rhythm one', () => {
    expect(grade({})).toBe('S')
    expect(grade({ right: 99 })).toBe('A')
    expect(grade({ right: 85 })).toBe('B') // 0.9
    expect(grade({ inRhythm: 63 })).toBe('B') // 0.9
    expect(grade({ right: 70 })).toBe('C')
    expect(grade({ right: 60 })).toBe('D')
    expect(grade({ right: 50 })).toBe('F')
    expect(grade({ inRhythm: 0 })).toBe('F')
  })

  it('takes one letter for a slow pace, and never more', () => {
    expect(grade({ ms: 32 * 2_300 })).toBe('S')
    expect(grade({ ms: 32 * 3_000 })).toBe('A')
    expect(grade({ ms: 32 * 60_000 })).toBe('A')
    expect(grade({ right: 50, ms: 32 * 60_000 })).toBe('F')
  })

  it('goes by the notes where no length could be judged', () => {
    expect(grade({ timed: 0, inRhythm: 0, right: 95 })).toBe('A')
    expect(readingGrade(EMPTY_TALLY, 25)).toBeNull()
  })
})

describe('beatResult', () => {
  const page = generatePage(5, 3)
  const spots = spotsOf(page.score)
  const clean = spots.map(() => ({ offMs: 20, missing: [], wrong: [] }))

  it('grades notes and timing, and no pace', () => {
    const { tally: all } = beatResult(page.score, clean)
    expect(all).toMatchObject({ right: spots.length, timed: spots.length })
    expect(paceOf(all)).toBeNull()
    expect(readingGrade(all, 25)).toBe('S')
  })

  it('counts a late note as read but off the beat, a missed one as neither', () => {
    const missed = spots[4]?.notes.map(({ note }) => note.midi) ?? []
    const {
      tally: some,
      misread,
      faults,
    } = beatResult(
      page.score,
      clean.map((spot, i) =>
        i === 2
          ? { ...spot, offMs: 320 }
          : i === 4
            ? { offMs: null, missing: missed, wrong: [] }
            : spot,
      ),
    )
    expect(faults).toMatchObject([{ spot: 2, kind: 'late' }])
    expect(misread).toMatchObject([{ spot: 4, wrong: [] }])
    expect(some).toMatchObject({
      right: spots.length - 1,
      timed: spots.length - 1,
      inRhythm: spots.length - 2,
    })
  })

  // §6.8: on the beat within 0.2 s, so a player steadily a little behind or
  // ahead of the metronome plays a page clean, repeated notes and all.
  it.each([60, 80, 100])('takes steady playing as clean at %i', (tempo) => {
    const misjudged: string[] = []
    for (let level = 4; level <= 10; level++) {
      for (let seed = 0; seed < 20; seed++) {
        const { score } = generatePage(level, seed * 7919)
        const spots = spotsOf(score)
        const beatMs = 60_000 / tempo
        const tickMs = beatMs / beatTicks(score.time)
        for (const by of [150, -150]) {
          const follower = new BeatFollower(
            spots.map(({ at, notes }) => ({
              atMs: at * tickMs,
              notes: notes.map(({ note }) => note.midi),
            })),
            beatMs,
          )
          for (const { at, notes } of spots) {
            const t = at * tickMs + by
            follower.onHeld(new Set(), t - 1)
            follower.onHeld(new Set(notes.map(({ note }) => note.midi)), t)
          }
          follower.onTime(1e9)
          const { tally } = beatResult(score, follower.results)
          if (tally.right !== tally.spots || tally.inRhythm !== tally.timed)
            misjudged.push(`level ${level}, seed ${seed}, ${by} ms`)
        }
      }
    }
    expect(misjudged).toEqual([])
  })
})

describe('pageResult', () => {
  const page = generatePage(5, 3)
  const spots = spotsOf(page.score)
  const beat = beatTicks(page.score.time)
  const steady = spots.map((spot) => ({
    startedAt: (spot.at / beat) * 1500,
    slips: 0,
    wrong: [],
  }))

  it('scores a clean, steady page at its pace', () => {
    const { tally: clean, faults } = pageResult(page.score, steady)
    expect(faults).toEqual([])
    expect(clean).toMatchObject({
      pages: 1,
      spots: spots.length,
      right: spots.length,
      timed: spots.length - 1,
      inRhythm: spots.length - 1,
    })
    expect(paceOf(clean)).toBeCloseTo(40)
    expect(readingGrade(clean, 25)).toBe('S')
  })

  it('takes a wrong key once, not again as a wait', () => {
    const late = steady.map((spot, i) => ({
      ...spot,
      startedAt: spot.startedAt + (i >= 3 ? 5000 : 0),
      slips: i === 3 ? 1 : 0,
    }))
    const { tally: slipped, faults } = pageResult(page.score, late)
    expect(faults).toEqual([])
    expect(slipped.right).toBe(spots.length - 1)
    expect(slipped.timed).toBe(spots.length - 2)
  })

  it('takes a wrong key inside a chord once too, on any page', () => {
    for (const level of [5, 7, 9]) {
      for (let seed = 0; seed < 100; seed++) {
        const { score } = generatePage(level, seed)
        const own = spotsOf(score)
        const chord = own.findIndex(
          ({ notes }, i) => i > 2 && i < own.length - 1 && notes.length > 1,
        )
        const follower = new ScoreFollower(
          own.map(({ notes }) => notes.map(({ note }) => note.midi)),
        )
        // The first key in time, a wrong one, and the rest two seconds later.
        let lost = 0
        own.forEach(({ at, notes }, i) => {
          const keys = notes.map(({ note }) => note.midi)
          const time = (at / beatTicks(score.time)) * 1000 + lost
          follower.onHeld(new Set(), time)
          if (i === chord) {
            follower.onHeld(new Set(keys.slice(0, 1)), time)
            follower.onHeld(new Set([...keys.slice(0, 1), 20]), time + 200)
            lost = 2000
          }
          follower.onHeld(new Set(keys), time + (i === chord ? lost : 0))
        })
        const { tally: slipped, faults } = pageResult(
          score,
          follower.state.played,
        )
        expect(faults).toEqual([])
        expect(slipped).toMatchObject({
          right: own.length - 1,
          timed: own.length - 3, // neither the wait for it nor the one after
        })
      }
    }
  })

  it('puts a slip down to the hand it was made in', () => {
    const at = spots.findIndex((spot) => spot.notes.length > 1)
    const bass = spots[at]?.notes.find(({ hand }) => hand === 'lh')
    const wrong = [(bass?.note.midi ?? 0) - 1]
    const { tally: slipped } = pageResult(
      page.score,
      steady.map((spot, i) => (i === at ? { ...spot, slips: 1, wrong } : spot)),
    )
    const { treble, bass: low, together } = slipped.skills
    expect(treble?.right).toBe(treble?.tries)
    expect(low?.right).toBe((low?.tries ?? 0) - 1)
    expect(together?.right).toBe((together?.tries ?? 0) - 1)
  })

  it('adds up', () => {
    const { tally: one } = pageResult(page.score, steady)
    const two = addTallies(one, one)
    expect(two.pages).toBe(2)
    expect(two.spots).toBe(2 * one.spots)
    expect(paceOf(two)).toBeCloseTo(paceOf(one) ?? 0)
  })
})
