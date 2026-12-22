import { describe, expect, it } from 'vitest'
import {
  combineDays,
  computeBestStreak,
  computeStreak,
  minutesOn,
  type PracticeDays,
} from './days'

function days(...entries: [string, number][]): PracticeDays {
  return Object.fromEntries(
    entries.map(([date, activeMinutes]) => [date, { date, activeMinutes }]),
  )
}

describe('combineDays', () => {
  it('adds up a day practiced on both sides and keeps the rest', () => {
    const all = combineDays(
      days(['2026-12-20', 6], ['2026-12-21', 12]),
      days(['2026-12-20', 4], ['2026-12-22', 3]),
    )
    expect(minutesOn(all, '2026-12-20')).toBe(10)
    expect(minutesOn(all, '2026-12-21')).toBe(12)
    expect(minutesOn(all, '2026-12-22')).toBe(3)
    expect(minutesOn(all, '2026-12-19')).toBe(0)
  })

  it('makes one streak of days neither side met alone', () => {
    const piano = days(['2026-12-20', 6], ['2026-12-21', 12])
    const melodies = days(['2026-12-20', 4], ['2026-12-22', 10])
    const today = '2026-12-22'
    expect(computeStreak(piano, 10, today)).toBe(1)
    expect(computeStreak(melodies, 10, today)).toBe(1)
    expect(computeStreak(combineDays(piano, melodies), 10, today)).toBe(3)
  })

  it('leaves the days it was given alone', () => {
    const piano = days(['2026-12-20', 6])
    combineDays(piano, days(['2026-12-20', 4]))
    expect(piano['2026-12-20']?.activeMinutes).toBe(6)
  })
})

describe('computeBestStreak', () => {
  it('finds the longest run, across a month end and out of order', () => {
    const records = days(
      ['2026-12-01', 10],
      ['2026-11-29', 10],
      ['2026-11-30', 10],
      ['2026-12-03', 10],
      ['2026-12-04', 2],
    )
    expect(computeBestStreak(records, 10)).toBe(3)
    expect(computeBestStreak({}, 10)).toBe(0)
  })
})
