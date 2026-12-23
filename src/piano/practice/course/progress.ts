import { LESSONS, type Lesson } from './lessons'
import type { RhythmId } from './patterns'

// How far the player is in the course (PIANO.md §6.11). Pure: the date comes in.

export interface CourseRecord {
  // The last lesson watched. Everything before it counts as watched too, also a
  // lesson the app only gains later.
  place: string | null
  // Watched since the player began here and not yet learned, in course order.
  fresh: readonly string[]
  // How many of a lesson's new chords were played, until it is learned: a long one
  // goes on from there.
  met?: Readonly<Record<string, number>>
  // The tempo each rhythm was last played at with both hands.
  tempos: Readonly<Partial<Record<RhythmId, number>>>
  // The first days each lesson was played whole, clean and up to speed.
  solidDays: Readonly<Record<string, readonly string[]>>
  // When each lesson comes back, once it was played (reviews.ts).
  reviews: Readonly<Record<string, Review>>
  // Whether the app plays a song's tune.
  tune: boolean
}

export interface Review {
  due: string // a date
  days: number // how long it was left alone for
  slipped?: true // it is back for a slip, and is left alone that long after
  piece?: string // what it was played on last
}

export const EMPTY_COURSE: CourseRecord = {
  place: null,
  fresh: [],
  tempos: {},
  solidDays: {},
  reviews: {},
  tune: true,
}

// One good day can be luck, so solid takes two.
export const DAYS_FOR_SOLID = 2

// The lessons the app can practice: all of sections 1 to 5.
export const OPEN_LESSONS: readonly Lesson[] = LESSONS

export function getLesson(id: string): Lesson | undefined {
  return LESSONS.find((lesson) => lesson.id === id)
}

const orderOf = (id: string | null) =>
  LESSONS.findIndex((lesson) => lesson.id === id)

export const isWatched = ({ place }: CourseRecord, id: string): boolean =>
  orderOf(id) <= orderOf(place)

export const watchedLessons = (record: CourseRecord): Lesson[] =>
  OPEN_LESSONS.filter(({ id }) => isWatched(record, id))

export const nextLesson = (record: CourseRecord): Lesson | undefined =>
  OPEN_LESSONS.find(({ id }) => !isWatched(record, id))

export const isSolid = ({ solidDays }: CourseRecord, id: string): boolean =>
  (solidDays[id]?.length ?? 0) >= DAYS_FOR_SOLID

const inOrder = (ids: Iterable<string>) =>
  [...new Set(ids)].sort((a, b) => orderOf(a) - orderOf(b))

// I've watched this one: it is the player's place, and new.
export function watch(record: CourseRecord, id: string): CourseRecord {
  if (getLesson(id) === undefined) return record
  return { ...record, place: id, fresh: inOrder([...record.fresh, id]) }
}

// Takes it back. The lessons after it go too, since a place is one spot in the
// list. What was played stays.
export function unwatch(record: CourseRecord, id: string): CourseRecord {
  const before = OPEN_LESSONS.filter(
    (lesson) => orderOf(lesson.id) < orderOf(id),
  )
  return {
    ...record,
    place: before.at(-1)?.id ?? null,
    fresh: record.fresh.filter((fresh) => orderOf(fresh) < orderOf(id)),
  }
}

export function learned(record: CourseRecord, id: string): CourseRecord {
  const { [id]: _, ...met } = record.met ?? {}
  return {
    ...record,
    fresh: record.fresh.filter((fresh) => fresh !== id),
    ...(record.met && { met }),
  }
}

export const meet = (
  record: CourseRecord,
  id: string,
  chords: number,
): CourseRecord => ({ ...record, met: { ...record.met, [id]: chords } })

export function addSolidDay(
  record: CourseRecord,
  id: string,
  date: string,
): CourseRecord {
  const days = record.solidDays[id] ?? []
  if (days.includes(date) || days.length >= DAYS_FOR_SOLID) return record
  return {
    ...record,
    solidDays: { ...record.solidDays, [id]: [...days, date].sort() },
  }
}
