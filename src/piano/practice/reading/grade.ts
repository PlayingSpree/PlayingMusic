// What a page played is worth (PIANO.md §6.8): the notes right first time, the
// notes in rhythm, the pace, and the letter they make. Tallies add up, so a
// session and a day are graded by the same sums as a page.

import {
  beatTicks,
  spotsOf,
  strayHand,
  type Hand,
  type Score,
  type Spot,
} from '../../theory'
import { ON_BEAT_MS, type BeatSpot } from '../beat'
import type { PlayedSpot } from '../follow'
import { readRhythm, type RhythmFault } from '../rhythm'
import type { ComboGrade } from '../stats'
import {
  addSkills,
  lengthSkill,
  spotSkills,
  type SkillCount,
  type SkillCounts,
  type SkillId,
} from './skills'

export interface ReadingTally {
  pages: number
  spots: number
  right: number // of the spots, right first time
  timed: number // the notes whose rhythm could be judged
  inRhythm: number // of those
  // At the player's own pace; a page to a beat adds none.
  beats: number
  ms: number // that the beats took
  skills: SkillCounts
}

export const EMPTY_TALLY: ReadingTally = {
  pages: 0,
  spots: 0,
  right: 0,
  timed: 0,
  inRhythm: 0,
  beats: 0,
  ms: 0,
  skills: {},
}

export function addTallies(a: ReadingTally, b: ReadingTally): ReadingTally {
  return {
    pages: a.pages + b.pages,
    spots: a.spots + b.spots,
    right: a.right + b.right,
    timed: a.timed + b.timed,
    inRhythm: a.inRhythm + b.inRhythm,
    beats: a.beats + b.beats,
    ms: a.ms + b.ms,
    skills: addSkills(a.skills, b.skills),
  }
}

export interface Misread {
  spot: number
  wrong: readonly number[] // the keys pressed instead
  missing: readonly number[] // the notes a beat went past
}

export interface PageResult {
  tally: ReadingTally
  misread: readonly Misread[]
  faults: readonly RhythmFault[]
}

// A page played at the player's own speed.
export function pageResult(
  score: Score,
  played: readonly PlayedSpot[],
): PageResult {
  const spots = spotsOf(score)
  const { judged, faults } = readRhythm(
    played.map(({ startedAt, slips, broken }, i) => ({
      at: spots[i]?.at ?? 0,
      startedAt,
      slipped: slips > 0,
      broken,
    })),
  )
  const misread = played.flatMap(
    ({ slips, wrong, missing = [] }, spot): Misread[] =>
      slips > 0 ? [{ spot, wrong, missing }] : [],
  )
  // The pace is of what was played.
  const first = Math.max(
    0,
    played.findIndex(({ silent }) => !silent),
  )
  const last = played.findLastIndex(({ silent }) => !silent)
  const ticks = (spots[last]?.at ?? 0) - (spots[first]?.at ?? 0)
  return tallied(score, spots.slice(0, played.length), misread, faults, {
    // A note's length is the wait until the next one.
    timed: judged.map((spot) => ({ spot, ticks: ticksAfter(spots, spot) })),
    beats: ticks / beatTicks(score.time),
    ms: (played[last]?.startedAt ?? 0) - (played[first]?.startedAt ?? 0),
  })
}

// A page played to a beat. A note is right when its key was played near its
// moment, and in rhythm when it was on it.
export function beatResult(
  score: Score,
  played: readonly BeatSpot[],
): PageResult {
  const spots = spotsOf(score)
  const misread = played.flatMap(({ missing, wrong }, spot): Misread[] =>
    missing.length + wrong.length > 0 ? [{ spot, wrong, missing }] : [],
  )
  const timed = played.flatMap(({ offMs, missing }, spot) =>
    offMs === null || missing.length > 0 ? [] : [{ spot, offMs }],
  )
  const faults = timed.flatMap(({ spot, offMs }): RhythmFault[] =>
    Math.abs(offMs) <= ON_BEAT_MS
      ? []
      : [
          {
            spot,
            kind: offMs < 0 ? 'early' : 'late',
            ms: Math.abs(offMs),
            playedTicks: 0,
            writtenTicks: 0,
          },
        ],
  )
  return tallied(score, spots, misread, faults, {
    // It is the note before that was held too short or too long.
    timed: timed.map(({ spot }) => ({
      spot,
      ticks: ticksAfter(spots, spot - 1),
    })),
    beats: 0,
    ms: 0,
  })
}

function ticksAfter(spots: readonly Spot[], spot: number): number {
  const from = spots[spot]
  const to = spots[spot + 1]
  return from === undefined || to === undefined ? 0 : to.at - from.at
}

function tallied(
  score: Score,
  spots: readonly Spot[],
  misread: readonly Misread[],
  faults: readonly RhythmFault[],
  {
    timed,
    beats,
    ms,
  }: {
    timed: readonly { spot: number; ticks: number }[]
    beats: number
    ms: number
  },
): PageResult {
  const skills = new Map<SkillId, SkillCount>()
  const count = (id: SkillId, right: boolean) => {
    const had = skills.get(id) ?? { tries: 0, right: 0 }
    skills.set(id, {
      tries: had.tries + 1,
      right: had.right + (right ? 1 : 0),
    })
  }
  const bySpot = new Map(misread.map((entry) => [entry.spot, entry]))
  spotSkills(score, spots).forEach((asked, i) => {
    const spot = spots[i]
    const entry = bySpot.get(i)
    // A mistake is the hand's it was made in: the other one's notes were read.
    const slipped = new Set<Hand>()
    if (spot !== undefined && entry !== undefined) {
      for (const key of entry.wrong) slipped.add(strayHand(key, spot))
      for (const key of entry.missing) slipped.add(strayHand(key, spot))
    }
    for (const [id, hands] of asked) {
      count(id, ![...hands].some((hand) => slipped.has(hand)))
    }
  })
  const uneven = new Set(faults.map(({ spot }) => spot))
  for (const { spot, ticks } of timed) {
    const id = lengthSkill(ticks)
    if (id !== null) count(id, !uneven.has(spot))
  }
  return {
    misread,
    faults,
    tally: {
      pages: 1,
      spots: spots.length,
      right: spots.length - misread.length,
      timed: timed.length,
      inRhythm: timed.length - faults.length,
      beats,
      ms,
      skills: Object.fromEntries(skills),
    },
  }
}

export function notesShare({ spots, right }: ReadingTally): number | null {
  return spots > 0 ? right / spots : null
}

export function rhythmShare({ timed, inRhythm }: ReadingTally): number | null {
  return timed > 0 ? inRhythm / timed : null
}

// Beats a minute over the whole of it, stops included.
export function paceOf({ beats, ms }: ReadingTally): number | null {
  return beats > 0 && ms > 0 ? (beats * 60_000) / ms : null
}

const NOTES_WEIGHT = 2 / 3

// Stricter than a chord's scale (§7.5): one note in five wrong is no A.
const LETTERS: readonly { grade: ComboGrade; from: number }[] = [
  { grade: 'S', from: 1 },
  { grade: 'A', from: 0.95 },
  { grade: 'B', from: 0.9 },
  { grade: 'C', from: 0.8 },
  { grade: 'D', from: 0.7 },
  { grade: 'F', from: -Infinity },
]

// Null with nothing played. A pace under the level's slow one costs one letter,
// however slow it is.
export function readingGrade(
  tally: ReadingTally,
  slowPace: number,
): ComboGrade | null {
  const notes = notesShare(tally)
  if (notes === null) return null
  const rhythm = rhythmShare(tally) ?? notes
  const score = NOTES_WEIGHT * notes + (1 - NOTES_WEIGHT) * rhythm
  // Thirds don't add up to 1 exactly.
  const at = LETTERS.findIndex(({ from }) => score >= from - 1e-9)
  const pace = paceOf(tally)
  const slow = pace !== null && pace < slowPace ? 1 : 0
  return LETTERS[Math.min(LETTERS.length - 1, at + slow)]?.grade ?? 'F'
}
