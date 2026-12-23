import { addDays } from '../../../shared/days'
import type { Lesson } from './lessons'
import {
  isSolid,
  watchedLessons,
  type CourseRecord,
  type Review,
} from './progress'

// When a lesson comes back (PIANO.md §6.11). One that isn't solid does every
// day. A solid one after 2 days, then 4, 8 and so on while it stays clean, and
// tomorrow after a slip. Pure: dates come in as 'YYYY-MM-DD'.

export const FIRST_REVIEW_DAYS = 2
export const MAX_REVIEW_DAYS = 128

// Empty for one never played here, which is before any date.
export function dueOn({ reviews, solidDays }: CourseRecord, id: string) {
  const review = reviews[id]
  if (review) return review.due
  // Made solid before there were reviews.
  const [, second] = solidDays[id] ?? []
  return second === undefined ? '' : addDays(second, FIRST_REVIEW_DAYS)
}

// Further off than it was ever left alone for, it was played while the clock was
// wrong, and would stay away for as long.
function isBack(record: CourseRecord, id: string, today: string): boolean {
  const due = dueOn(record, id)
  const days = record.reviews[id]?.days ?? FIRST_REVIEW_DAYS
  return due <= today || due > addDays(today, days)
}

// The new ones are learned first.
export const isDue = (
  record: CourseRecord,
  id: string,
  today: string,
): boolean => !record.fresh.includes(id) && isBack(record, id, today)

// After a whole play of the lesson, its solid day already counted.
export function reviewed(
  record: CourseRecord,
  id: string,
  today: string,
  { clean, piece }: { clean: boolean; piece: string },
): CourseRecord {
  const due = dueOn(record, id)
  const { days = FIRST_REVIEW_DAYS, slipped } = record.reviews[id] ?? {}
  const tomorrow = addDays(today, 1)
  const next = (): Omit<Review, 'piece'> => {
    if (!isSolid(record, id)) return { due: tomorrow, days: 1 }
    // Solid only now: until then it was left alone for a day at a time.
    if (clean && days < FIRST_REVIEW_DAYS) {
      return {
        due: addDays(today, FIRST_REVIEW_DAYS),
        days: FIRST_REVIEW_DAYS,
      }
    }
    // Played more often than asked: that says nothing about how long it keeps.
    // A second slip the day of the first says nothing new either.
    const early = !isBack(record, id, today)
    if (early && (clean || slipped)) {
      return { due, days, ...(slipped && { slipped }) }
    }
    if (clean) {
      const longer = slipped ? days : Math.min(MAX_REVIEW_DAYS, 2 * days)
      return { due: addDays(today, longer), days: longer }
    }
    const shorter = Math.max(FIRST_REVIEW_DAYS, Math.floor(days / 2))
    return { due: tomorrow, days: shorter, slipped: true }
  }
  return {
    ...record,
    reviews: { ...record.reviews, [id]: { ...next(), piece } },
  }
}

// The ones not solid come up most: two of them to each solid one, and of either
// the one left alone longest first.
const UNSOLID_IN_A_ROW = 2

export function dueLessons(record: CourseRecord, today: string): Lesson[] {
  const due = watchedLessons(record)
    .filter(({ id }) => isDue(record, id, today))
    .sort((a, b) => dueOn(record, a.id).localeCompare(dueOn(record, b.id)))
  const solid = due.filter(({ id }) => isSolid(record, id))
  const others = due.filter(({ id }) => !isSolid(record, id))
  const dealt: Lesson[] = []
  while (others.length > 0) {
    dealt.push(...others.splice(0, UNSOLID_IN_A_ROW), ...solid.splice(0, 1))
  }
  return [...dealt, ...solid]
}
