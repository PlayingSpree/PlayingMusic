// The practice routine (PIANO.md §6.13): what a session holds, in which order,
// and why each thing was picked. Pure: the day and everything saved come in, and
// the store plays what comes out.

import type { Side } from './combos'
import {
  dueLessons,
  getLesson,
  watchedLessons,
  type CourseRecord,
} from './course'
import { barMap, type BarMark } from './pieces/marks'

// What the player is working on. Every session is built around it.
export type RoutineGoal = { kind: 'course' } | { kind: 'piece'; id: string }

// The easy starts, in the order they take turns.
export const EASY_STARTS = [
  'chords',
  'reading',
  'scales',
  'songsByEar',
] as const
export type EasyStart = (typeof EASY_STARTS)[number]

export interface RoutineRecord {
  goal: RoutineGoal | null
  lastEasy: EasyStart | null // whose turn it was
  folded: boolean // the question about a goal, by Not now
}

export const EMPTY_ROUTINE: RoutineRecord = {
  goal: null,
  lastEasy: null,
  folded: false,
}

export type SessionSize = 'short' | 'normal'

type Slot = 'easy' | 'goal' | 'pick'

// In active minutes. The lengths are a choice, not a finding: no study tests them.
const SESSIONS: Record<
  SessionSize,
  readonly { slot: Slot; minutes: number }[]
> = {
  short: [{ slot: 'goal', minutes: 10 }],
  normal: [
    { slot: 'easy', minutes: 5 },
    { slot: 'goal', minutes: 10 },
    { slot: 'pick', minutes: 5 },
  ],
}

// Why a thing was picked: only what is saved, never a guess.
export type Reason =
  | { kind: 'passed'; count: number }
  | { kind: 'level'; level: number }
  | { kind: 'songs'; step: number }
  | { kind: 'newLesson'; name: string }
  | { kind: 'due'; count: number }
  | { kind: 'nothingNew' }
  | { kind: 'slipped' | 'unplayed'; bars: number }
  | { kind: 'allClean' }

export type Thing = { minutes: number } & (
  | { kind: 'easy'; easy: EasyStart; reason: Reason }
  | { kind: 'course'; reason: Reason }
  | { kind: 'piece'; id: string; name: string; reason: Reason }
  | { kind: 'pick' }
)

// As much of a saved piece as the routine reads.
export interface RoutinePiece {
  id: string
  name: string
  bars: number
  marks?: readonly BarMark[]
}

export interface RoutineFacts {
  today: string
  passed: Readonly<Record<Side, number>>
  readingLevel: number | null
  songStep: number
  course: CourseRecord
  pieces: readonly RoutinePiece[]
}

// The goal as it stands, or null when there is none to work on: none picked, its
// piece removed, or no place in the course.
export type GoalInHand =
  | { kind: 'course'; lesson: string } // its name
  | { kind: 'piece'; piece: RoutinePiece }

export function goalInHand(
  { goal }: RoutineRecord,
  { course, pieces }: Pick<RoutineFacts, 'course' | 'pieces'>,
): GoalInHand | null {
  if (goal === null) return null
  if (goal.kind === 'course') {
    const lesson = lessonAt(course)
    return lesson === null ? null : { kind: 'course', lesson }
  }
  const piece = pieces.find(({ id }) => id === goal.id)
  return piece === undefined ? null : { kind: 'piece', piece }
}

// The new lesson, or else the last one watched.
function lessonAt(course: CourseRecord): string | null {
  if (course.place === null) return null
  return (newLesson(course) ?? getLesson(course.place))?.name ?? null
}

const newLesson = (course: CourseRecord) =>
  watchedLessons(course).find(({ id }) => course.fresh.includes(id))

// What can't be played yet is left out: nothing passed, or no reading level.
// Songs by ear needs nothing, so there is always one.
function easyReason(easy: EasyStart, facts: RoutineFacts): Reason | null {
  switch (easy) {
    case 'chords':
    case 'scales': {
      const count = facts.passed[easy]
      return count > 0 ? { kind: 'passed', count } : null
    }
    case 'reading': {
      const level = facts.readingLevel
      return level === null ? null : { kind: 'level', level }
    }
    case 'songsByEar':
      return { kind: 'songs', step: facts.songStep }
  }
}

// By session and not by weekday, so a missed day skips nobody's turn.
function easyStart(last: EasyStart | null, facts: RoutineFacts) {
  const from = last === null ? 0 : EASY_STARTS.indexOf(last) + 1
  for (let i = 0; i < EASY_STARTS.length; i++) {
    const easy = EASY_STARTS[(from + i) % EASY_STARTS.length]
    const reason = easy && easyReason(easy, facts)
    if (easy && reason) return { easy, reason }
  }
  throw new Error('Songs by ear is always there')
}

function courseReason(course: CourseRecord, today: string): Reason {
  const lesson = newLesson(course)
  if (lesson !== undefined) return { kind: 'newLesson', name: lesson.name }
  const count = dueLessons(course, today).length
  return count > 0 ? { kind: 'due', count } : { kind: 'nothingNew' }
}

function pieceReason({ bars, marks = [] }: RoutinePiece): Reason {
  const map = barMap(bars, marks)
  const slipped = map.filter(({ state }) => state === 'slipped').length
  if (slipped > 0) return { kind: 'slipped', bars: slipped }
  const unplayed = map.filter(({ state }) => state === 'new').length
  return unplayed > 0
    ? { kind: 'unplayed', bars: unplayed }
    : { kind: 'allClean' }
}

// How far a whole session is. Minutes past a thing's plan count toward it, so a
// goal that ran over isn't owed again by what comes after.
export function sessionTime(
  things: readonly Thing[],
  playedMs: readonly number[],
): { playedMs: number; minutes: number; isUp: boolean } {
  const played = playedMs.reduce((sum, ms) => sum + ms, 0)
  const minutes = things.reduce((sum, thing) => sum + thing.minutes, 0)
  return { playedMs: played, minutes, isUp: played >= minutes * 60_000 }
}

// The things of a session, first to last; null without a goal to build it on.
export function planRoutine(
  size: SessionSize,
  record: RoutineRecord,
  facts: RoutineFacts,
): readonly Thing[] | null {
  const goal = goalInHand(record, facts)
  if (goal === null) return null
  return SESSIONS[size].map(({ slot, minutes }): Thing => {
    switch (slot) {
      case 'easy':
        return { kind: 'easy', minutes, ...easyStart(record.lastEasy, facts) }
      case 'pick':
        return { kind: 'pick', minutes }
      case 'goal': {
        if (goal.kind === 'course') {
          const reason = courseReason(facts.course, facts.today)
          return { kind: 'course', minutes, reason }
        }
        const { id, name } = goal.piece
        const reason = pieceReason(goal.piece)
        return { kind: 'piece', id, name, minutes, reason }
      }
    }
  })
}
