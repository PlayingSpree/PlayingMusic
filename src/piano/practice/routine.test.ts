import { describe, expect, it } from 'vitest'
import {
  EMPTY_COURSE,
  getLesson,
  learned,
  reviewed,
  watch,
  watchedLessons,
  type CourseRecord,
} from './course'
import {
  EMPTY_ROUTINE,
  goalInHand,
  planRoutine,
  sessionTime,
  type EasyStart,
  type RoutineFacts,
  type RoutinePiece,
  type RoutineRecord,
} from './routine'

const TODAY = '2026-12-23'
const LESSON = 'half-beat-bounce'
const NAME = getLesson(LESSON)?.name
const mark = (bar: number, slips: number) => ({ bar, slips, clean: 0 })
const WALTZ: RoutinePiece = { id: 'a', name: 'Waltz', bars: 4 }

const facts = (patch: Partial<RoutineFacts> = {}): RoutineFacts => ({
  today: TODAY,
  passed: { chords: 12, scales: 3 },
  readingLevel: 4,
  songStep: 0,
  course: watch(EMPTY_COURSE, LESSON),
  pieces: [WALTZ],
  ...patch,
})
const COURSE: RoutineRecord = { ...EMPTY_ROUTINE, goal: { kind: 'course' } }
const PIECE: RoutineRecord = {
  ...EMPTY_ROUTINE,
  goal: { kind: 'piece', id: 'a' },
}
const kinds = (things: ReturnType<typeof planRoutine>) =>
  things?.map(({ kind, minutes }) => [kind, minutes])

describe('a session', () => {
  it('is the goal alone when short, with something either side when normal', () => {
    expect(kinds(planRoutine('short', COURSE, facts()))).toEqual([
      ['course', 10],
    ])
    expect(kinds(planRoutine('short', PIECE, facts()))).toEqual([['piece', 10]])
    expect(kinds(planRoutine('normal', COURSE, facts()))).toEqual([
      ['easy', 5],
      ['course', 10],
      ['pick', 5],
    ])
    expect(kinds(planRoutine('normal', PIECE, facts()))).toEqual([
      ['easy', 5],
      ['piece', 10],
      ['pick', 5],
    ])
  })
})

describe('how far a session is', () => {
  it('counts the minutes past a thing’s plan toward the whole', () => {
    const things = planRoutine('normal', PIECE, facts()) ?? []
    const MIN = 60_000
    expect(sessionTime(things, [6 * MIN, 0, 0])).toEqual({
      playedMs: 6 * MIN,
      minutes: 20,
      isUp: false,
    })
    // The goal ran over, so nothing is owed by the last thing.
    expect(sessionTime(things, [5 * MIN, 15 * MIN, 0]).isUp).toBe(true)
  })
})

describe('the goal', () => {
  it('is nothing until one is picked', () => {
    expect(goalInHand(EMPTY_ROUTINE, facts())).toBeNull()
    expect(planRoutine('normal', EMPTY_ROUTINE, facts())).toBeNull()
  })

  it('is gone with its piece', () => {
    expect(goalInHand(PIECE, facts())).toEqual({ kind: 'piece', piece: WALTZ })
    const removed = facts({ pieces: [{ ...WALTZ, id: 'b' }] })
    expect(goalInHand(PIECE, removed)).toBeNull()
    expect(planRoutine('short', PIECE, removed)).toBeNull()
  })

  it('is no course without a place in it', () => {
    expect(goalInHand(COURSE, facts())).toEqual({
      kind: 'course',
      lesson: NAME,
    })
    expect(goalInHand(COURSE, facts({ course: EMPTY_COURSE }))).toBeNull()
  })
})

describe('the easy start', () => {
  // Which one each of the next sessions has.
  const turns = (patch: Partial<RoutineFacts>, count = 5) => {
    const seen: EasyStart[] = []
    let record = COURSE
    for (let i = 0; i < count; i++) {
      const [first] = planRoutine('normal', record, facts(patch)) ?? []
      if (first?.kind !== 'easy') throw new Error('no easy start')
      seen.push(first.easy)
      record = { ...record, lastEasy: first.easy }
    }
    return seen
  }

  it('takes turns', () => {
    expect(turns({})).toEqual([
      'chords',
      'reading',
      'scales',
      'songsByEar',
      'chords',
    ])
  })

  it('leaves out what isn’t set up', () => {
    expect(turns({ passed: { chords: 0, scales: 3 } }, 4)).toEqual([
      'reading',
      'scales',
      'songsByEar',
      'reading',
    ])
    expect(turns({ passed: { chords: 5, scales: 0 } }, 4)).toEqual([
      'chords',
      'reading',
      'songsByEar',
      'chords',
    ])
    expect(turns({ readingLevel: null }, 4)).toEqual([
      'chords',
      'scales',
      'songsByEar',
      'chords',
    ])
    expect(
      turns({ readingLevel: null, passed: { chords: 0, scales: 0 } }, 2),
    ).toEqual(['songsByEar', 'songsByEar'])
  })

  it('stays the same until it was somebody’s turn', () => {
    const plan = () => planRoutine('normal', COURSE, facts())?.[0]
    expect(plan()).toEqual(plan())
    expect(plan()).toMatchObject({ reason: { kind: 'passed', count: 12 } })
  })
})

describe('why the goal’s part was picked', () => {
  const why = (record: RoutineRecord, patch: Partial<RoutineFacts>) => {
    const thing = planRoutine('short', record, facts(patch))?.[0]
    return thing && 'reason' in thing ? thing.reason : null
  }
  const piece = (marks: RoutinePiece['marks']) =>
    why(PIECE, { pieces: [{ ...WALTZ, ...(marks && { marks }) }] })

  it('is a piece’s slipped bars, then its new ones, then none', () => {
    expect(piece([mark(0, 0), mark(1, 3), mark(2, 1)])).toEqual({
      kind: 'slipped',
      bars: 2,
    })
    expect(piece([mark(0, 0)])).toEqual({ kind: 'unplayed', bars: 3 })
    expect(piece(undefined)).toEqual({ kind: 'unplayed', bars: 4 })
    expect(piece([0, 1, 2, 3].map((bar) => mark(bar, 0)))).toEqual({
      kind: 'allClean',
    })
  })

  it('is the course’s new lesson, then what is due, then nothing new', () => {
    const course = (record: CourseRecord) => why(COURSE, { course: record })
    const fresh = watch(EMPTY_COURSE, 'straight-beat')
    expect(course(fresh)).toEqual({
      kind: 'newLesson',
      name: getLesson('straight-beat')?.name,
    })
    const known = learned(fresh, 'straight-beat')
    const due = course(known)
    expect(due?.kind).toBe('due')
    let all = known
    for (const { id } of watchedLessons(known)) {
      all = reviewed(all, id, TODAY, { clean: true, piece: 'x' })
    }
    expect(course(all)).toEqual({ kind: 'nothingNew' })
  })
})
