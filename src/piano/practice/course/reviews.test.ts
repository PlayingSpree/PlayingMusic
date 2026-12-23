import { describe, expect, it } from 'vitest'
import { addDays } from '../../../shared/days'
import {
  addSolidDay,
  EMPTY_COURSE,
  learned,
  watch,
  type CourseRecord,
} from './progress'
import { dueLessons, dueOn, isDue, MAX_REVIEW_DAYS, reviewed } from './reviews'

const ID = 'straight-beat'
const at = (id: string) => learned(watch(EMPTY_COURSE, id), id)
const play = (record: CourseRecord, today: string, clean = true) =>
  reviewed(record, ID, today, { clean, piece: 'one-four-five' })
// Clean and up to speed on two days running.
const solid = (() => {
  let record = at('half-beat-bounce')
  for (const day of ['2026-12-01', '2026-12-02']) {
    record = play(addSolidDay(record, ID, day), day)
  }
  return record
})()

describe('when a lesson comes back', () => {
  it('is every day until it is solid', () => {
    const record = at(ID)
    expect(isDue(record, ID, '2026-12-01')).toBe(true)
    const once = play(record, '2026-12-01')
    expect(isDue(once, ID, '2026-12-01')).toBe(false)
    expect(isDue(once, ID, '2026-12-02')).toBe(true)
    expect(dueOn(play(once, '2026-12-02', false), ID)).toBe('2026-12-03')
  })

  it('is 2 days after it became solid, then 4, 8 and 16', () => {
    let record = solid
    const gaps = [2, 4, 8, 16]
    let today = '2026-12-02'
    for (const days of gaps) {
      expect(dueOn(record, ID)).toBe(addDays(today, days))
      today = dueOn(record, ID)
      record = play(record, today)
    }
  })

  it('is tomorrow after a slip, and then half as long as before', () => {
    const later = play(play(solid, '2026-12-04'), '2026-12-08')
    expect(dueOn(later, ID)).toBe('2026-12-16')
    const slipped = play(later, '2026-12-16', false)
    expect(dueOn(slipped, ID)).toBe('2026-12-17')
    // Again the same day: once is enough.
    expect(play(slipped, '2026-12-16', false)).toEqual(slipped)
    // It had been left alone for 8 days.
    const back = play(slipped, '2026-12-17')
    expect(dueOn(back, ID)).toBe('2026-12-21')
    expect(dueOn(play(back, '2026-12-21'), ID)).toBe('2026-12-29')
  })

  it('is halved by a slip the day before it was due, too', () => {
    const later = play(play(solid, '2026-12-04'), '2026-12-08')
    const slipped = play(later, '2026-12-15', false)
    expect(dueOn(slipped, ID)).toBe('2026-12-16')
    expect(dueOn(play(slipped, '2026-12-16'), ID)).toBe('2026-12-20')
  })

  it('is 2 days after it became solid, also on its second play that day', () => {
    let record = play(addSolidDay(at(ID), ID, '2026-12-01'), '2026-12-01')
    // Clean, but slower than it has to be, and then up to speed.
    record = play(record, '2026-12-02')
    record = play(addSolidDay(record, ID, '2026-12-02'), '2026-12-02')
    expect(dueOn(record, ID)).toBe('2026-12-04')
  })

  it('is not kept away by a day the clock was wrong', () => {
    const early = play(solid, '2031-01-01')
    expect(isDue(early, ID, '2026-12-23')).toBe(true)
    expect(dueOn(play(early, '2026-12-23'), ID)).toBe('2026-12-31')
    const learning = play(at(ID), '2031-01-01')
    expect(isDue(learning, ID, '2026-12-23')).toBe(true)
  })

  it('comes sooner after a slip before its day, not later for a clean one', () => {
    const later = play(play(solid, '2026-12-04'), '2026-12-08')
    expect(dueOn(play(later, '2026-12-09'), ID)).toBe('2026-12-16')
    expect(dueOn(play(later, '2026-12-09', false), ID)).toBe('2026-12-10')
  })

  it('counts from the day it became solid, where no review was kept', () => {
    const record = { ...solid, reviews: {} }
    expect(dueOn(record, ID)).toBe('2026-12-04')
    expect(dueOn(play(record, '2026-12-10'), ID)).toBe('2026-12-14')
  })

  it('is never further off than the limit', () => {
    let record = solid
    for (let i = 0; i < 20; i++) record = play(record, dueOn(record, ID))
    expect(record.reviews[ID]?.days).toBe(MAX_REVIEW_DAYS)
  })
})

describe('what is due', () => {
  const ids = (record: CourseRecord, today: string) =>
    dueLessons(record, today).map(({ id }) => id)

  it('is everything watched before Course was first opened', () => {
    expect(ids(watch(EMPTY_COURSE, 'half-beat-bounce'), '2026-12-23')).toEqual([
      'left-note-right-chord',
      'c-family',
      ID,
      'broken-chord-ballad',
    ])
  })

  it('takes two that aren’t solid to each one that is', () => {
    expect(ids(solid, '2026-12-03')).not.toContain(ID)
    expect(ids(solid, '2026-12-04')).toEqual([
      'left-note-right-chord',
      'c-family',
      ID,
      'broken-chord-ballad',
      'half-beat-bounce',
    ])
  })

  it('begins with the one left alone longest', () => {
    const record = reviewed(solid, 'left-note-right-chord', '2026-12-03', {
      clean: true,
      piece: 'x',
    })
    expect(ids(record, '2026-12-04')).toEqual([
      'c-family',
      'broken-chord-ballad',
      ID,
      'half-beat-bounce',
      'left-note-right-chord',
    ])
  })
})
