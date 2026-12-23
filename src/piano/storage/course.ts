// Course's saved record (PIANO.md §6.11, §8). A field of the piano side's state
// added within v2, so a save or backup without one reads as never opened.

import {
  addSolidDay,
  DAYS_FOR_SOLID,
  EMPTY_COURSE,
  getLesson,
  learned,
  MAX_TEMPO,
  meet,
  reviewed,
  RHYTHMS,
  startTempo,
  unwatch,
  watch,
  type CourseRecord,
  type Review,
  type RhythmId,
} from '../practice/course'
import { DATE_KEY_PATTERN, localDateKey } from '../../shared/days'
import type { AppStorage } from './appStorage'

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []

const isLesson = (id: string) => getLesson(id) !== undefined

export function sanitizeCourse(value: unknown): CourseRecord {
  const raw = asRecord(value)
  const { place } = raw
  if (typeof place !== 'string' || !isLesson(place)) {
    // The rest is worth keeping: it is what was played.
    return { ...sanitizePlayed(raw), place: null, fresh: [] }
  }
  return {
    ...sanitizePlayed(raw),
    place,
    fresh: [...new Set(strings(raw.fresh))].filter(isLesson),
  }
}

function sanitizePlayed(
  raw: Record<string, unknown>,
): Omit<CourseRecord, 'place' | 'fresh'> {
  const tempos: Partial<Record<RhythmId, number>> = {}
  for (const [id, tempo] of Object.entries(asRecord(raw.tempos))) {
    if (!Object.hasOwn(RHYTHMS, id)) continue
    const rhythm = id as RhythmId
    if (typeof tempo !== 'number') continue
    if (tempo >= startTempo(rhythm) && tempo <= MAX_TEMPO) {
      tempos[rhythm] = tempo
    }
  }
  const solidDays: Record<string, readonly string[]> = {}
  for (const [id, value] of Object.entries(asRecord(raw.solidDays))) {
    const days = [...new Set(strings(value))]
      .filter((day) => DATE_KEY_PATTERN.test(day))
      .sort()
      .slice(0, DAYS_FOR_SOLID)
    if (isLesson(id) && days.length > 0) solidDays[id] = days
  }
  const reviews: Record<string, Review> = {}
  for (const [id, value] of Object.entries(asRecord(raw.reviews))) {
    const { due, days, slipped, piece } = asRecord(value)
    if (!isLesson(id) || typeof due !== 'string') continue
    if (!DATE_KEY_PATTERN.test(due) || !isCount(days)) continue
    reviews[id] = {
      due,
      days,
      ...(slipped === true && { slipped }),
      ...(typeof piece === 'string' && { piece }),
    }
  }
  const met = Object.fromEntries(
    Object.entries(asRecord(raw.met)).filter(
      (entry): entry is [string, number] =>
        isLesson(entry[0]) && isCount(entry[1]),
    ),
  )
  return {
    ...(Object.keys(met).length > 0 && { met }),
    tempos,
    solidDays,
    reviews,
    tune: raw.tune !== false,
  }
}

const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 1

export const emptyCourse = (): CourseRecord => EMPTY_COURSE

// Where the course store keeps its record.
export class PersistedCourse {
  private readonly storage: AppStorage
  readonly today: () => string

  constructor(
    storage: AppStorage,
    today: () => string = () => localDateKey(new Date()),
  ) {
    this.storage = storage
    this.today = today
  }

  get record(): CourseRecord {
    return this.storage.state.course
  }

  watch(id: string): void {
    this.update((course) => watch(course, id))
  }

  unwatch(id: string): void {
    this.update((course) => unwatch(course, id))
  }

  learned(id: string): void {
    this.update((course) => learned(course, id))
  }

  meet(id: string, chords: number): void {
    this.update((course) => meet(course, id, chords))
  }

  setTempo(rhythm: RhythmId, beatsPerMinute: number): void {
    this.update((course) => ({
      ...course,
      tempos: { ...course.tempos, [rhythm]: beatsPerMinute },
    }))
  }

  addSolidDay(id: string): void {
    this.update((course) => addSolidDay(course, id, this.today()))
  }

  // After addSolidDay, which says how long it can be left alone.
  reviewed(id: string, play: { clean: boolean; piece: string }): void {
    this.update((course) => reviewed(course, id, this.today(), play))
  }

  setTune(tune: boolean): void {
    this.update((course) => ({ ...course, tune }))
  }

  private update(change: (course: CourseRecord) => CourseRecord): void {
    this.storage.update((state) => ({ ...state, course: change(state.course) }))
  }
}
