import { describe, expect, it } from 'vitest'
import { EMPTY_TALLY, type ReadingTally } from '../practice/reading'
import { fakeBrowser } from '../../shared/testing'
import { AppStorage } from './appStorage'
import { exportBackupJson, parseBackup } from './backup'
import { migrateState } from './migrate'
import {
  emptyReading,
  pagesRead,
  PersistedReading,
  hardLately,
  readingBaseline,
  sanitizeReading,
} from './reading'
import { defaultState, STATE_STORAGE_KEY } from './schema'

const tally = (patch: Partial<ReadingTally> = {}): ReadingTally => ({
  pages: 1,
  spots: 20,
  right: 18,
  timed: 17,
  inRhythm: 16,
  beats: 30.5,
  ms: 41_000.25,
  skills: { leaps: { tries: 8, right: 5 } },
  ...patch,
})

// A save as 1.3.0 left it: everything but the reading field.
function olderSave() {
  const state = {
    ...defaultState(),
    bestComboStreak: 9,
    dailyRecords: {
      '2026-12-22': {
        date: '2026-12-22',
        activeMinutes: 12,
        prompts: 30,
        firstTrySuccesses: 25,
        timedPrompts: 30,
        timeToCorrectMs: 60_000,
      },
    },
  } as Record<string, unknown>
  delete state.reading
  return state
}

describe('an older save', () => {
  it('loads whole, as never having read a page', () => {
    expect(migrateState(olderSave())).toEqual({
      ...olderSave(),
      reading: emptyReading(),
    })
  })

  it('loads from an older backup file', () => {
    const file = JSON.stringify({
      kind: 'playingchord-backup',
      exportedAt: '2026-12-22T09:30:00.000Z',
      state: olderSave(),
    })
    expect(parseBackup(file)).toMatchObject({
      ok: true,
      state: { bestComboStreak: 9, reading: emptyReading() },
    })
  })
})

describe('PersistedReading', () => {
  it('keeps the level, the length and the day’s pages, across a reload', () => {
    const browser = fakeBrowser()
    const reading = new PersistedReading(
      new AppStorage(browser.open()),
      () => '2026-12-23',
    )
    reading.choose({ level: 4 })
    reading.choose({ length: null })
    reading.addPage(4, tally(), 'B')
    reading.addPage(4, tally(), 'B')
    reading.addPage(5, tally(), 'B')
    const again = new PersistedReading(new AppStorage(browser.open())).record
    expect(again).toMatchObject({ level: 4, length: null })
    expect(again.days['2026-12-23']?.[4]).toMatchObject({ pages: 2, spots: 40 })
    expect(pagesRead(again)).toBe(3)
  })

  it('adds to what another window read', () => {
    const browser = fakeBrowser()
    const [one, two] = [browser.open(), browser.open()].map(
      (kv) => new PersistedReading(new AppStorage(kv), () => '2026-12-23'),
    )
    one?.addPage(3, tally(), 'B')
    two?.addPage(3, tally(), 'B')
    expect(one && pagesRead(one.record)).toBe(2)
  })

  it('goes through a backup', () => {
    const browser = fakeBrowser()
    const storage = new AppStorage(browser.open())
    new PersistedReading(storage).addPage(2, tally(), 'B')
    const parsed = parseBackup(exportBackupJson(storage.state, new Date()))
    expect(parsed.ok && parsed.state).toEqual(storage.state)
    expect(browser.data.has(STATE_STORAGE_KEY)).toBe(true)
  })
})

describe('sanitizeReading', () => {
  it('keeps what is sound and drops the rest', () => {
    const good = {
      ...emptyReading(),
      vanish: true,
      beat: true,
      unmarked: true,
      tempo: 75,
      recent: ['B', 'A'],
      level: 7,
      length: 10,
      days: { '2026-12-23': { 7: tally() } },
    }
    expect(sanitizeReading(good)).toEqual(good)
    expect(sanitizeReading('junk')).toEqual(emptyReading())
    expect(
      sanitizeReading({
        level: 11,
        length: 4,
        tempo: 300,
        again: 'yes',
        recent: ['B', 'Z', 3],
        days: {
          'some day': { 1: tally() },
          '2026-12-21': { 1: tally({ right: 21 }), 0: tally() },
          '2026-12-22': { 1: { ...EMPTY_TALLY, ms: 'long' }, 2: tally() },
        },
      }),
    ).toEqual({
      ...emptyReading(),
      recent: ['B'],
      days: { '2026-12-22': { 2: tally() } },
    })
  })
})

describe('what the days say', () => {
  const days = Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [
      `2026-12-0${i + 1}`,
      { 4: tally({ right: 10 + i }), 5: tally({ right: 1 }) },
    ]),
  )
  const record = { ...emptyReading(), level: 4, days }

  it('compares a day only with earlier ones at its level', () => {
    const base = readingBaseline(record, 4, '2026-12-03')
    expect(base).toMatchObject({ pages: 2, right: 21 })
    expect(readingBaseline(record, 4, '2026-12-01')).toBeNull()
    expect(readingBaseline(record, 6, '2026-12-09')).toBeNull()
  })

  it('lets what was hard long ago go', () => {
    expect(hardLately(record, 4)[0]).toMatchObject({ id: 'leaps', tries: 40 })
  })
})

describe('the last pages', () => {
  it('are kept for one level at a time', () => {
    const reading = new PersistedReading(new AppStorage(fakeBrowser().open()))
    reading.choose({ level: 4 })
    for (const grade of ['F', 'A', 'B', 'S', 'A', 'B'] as const) {
      reading.addPage(4, tally(), grade)
    }
    expect(reading.record.recent).toEqual(['A', 'B', 'S', 'A', 'B'])
    reading.choose({ level: 4, vanish: true })
    expect(reading.record.recent).toHaveLength(5)
    reading.choose({ level: 5 })
    expect(reading.record.recent).toEqual([])
  })
})
