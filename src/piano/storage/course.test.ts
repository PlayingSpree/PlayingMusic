import { describe, expect, it } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import { EMPTY_COURSE, type CourseRecord } from '../practice/course'
import { AppStorage } from './appStorage'
import { exportBackupJson, parseBackup } from './backup'
import { PersistedCourse, sanitizeCourse } from './course'
import { migrateState } from './migrate'
import { defaultState, STATE_STORAGE_KEY } from './schema'

const played: CourseRecord = {
  place: 'half-beat-bounce',
  fresh: ['half-beat-bounce'],
  tempos: { 'straight-beat': 90, 'half-beat-bounce': 65 },
  solidDays: { 'straight-beat': ['2026-12-20', '2026-12-23'] },
  reviews: {
    'straight-beat': { due: '2026-12-25', days: 2, piece: 'auld-lang-syne' },
    'c-family': { due: '2026-12-24', days: 1 },
    'left-note-right-chord': { due: '2026-12-24', days: 4, slipped: true },
  },
  tune: false,
}

// A save as 1.4.0 left it: everything but the course field.
function olderSave() {
  const { course: _, ...state } = {
    ...defaultState(),
    bestComboStreak: 9,
    dailyRecords: {
      '2026-12-22': {
        date: '2026-12-22',
        activeMinutes: 12,
        prompts: 30,
        firstTrySuccesses: 25,
        timedPrompts: 30,
        totalTimeMs: 40_000,
      },
    },
  }
  return state
}

describe('the course record', () => {
  it('survives a save and a backup', () => {
    const state = { ...defaultState(), course: played }
    expect(migrateState(JSON.parse(JSON.stringify(state))).course).toEqual(
      played,
    )
    const backup = parseBackup(exportBackupJson(state, new Date()))
    expect(backup.ok && backup.state.course).toEqual(played)
  })

  it('is empty in an older save and backup, which keep all they had', () => {
    const older = olderSave()
    const loaded = migrateState(older)
    expect(loaded.course).toEqual(EMPTY_COURSE)
    expect(loaded.bestComboStreak).toBe(9)
    expect(loaded.dailyRecords['2026-12-22']?.activeMinutes).toBe(12)
    const file = JSON.stringify({
      kind: 'playingchord-backup',
      exportedAt: '2026-12-22T10:00:00.000Z',
      state: older,
    })
    const backup = parseBackup(file)
    expect(backup.ok && backup.state.course).toEqual(EMPTY_COURSE)
    expect(migrateState({ version: 1 }).course).toEqual(EMPTY_COURSE)
  })

  it('keeps how many chords of a lesson were met, where that is a count', () => {
    const met = { inversions: 12, sevenths: 0, sixths: 'x', nowhere: 3 }
    expect(sanitizeCourse({ ...played, met })).toEqual({
      ...played,
      met: { inversions: 12 },
    })
    expect(sanitizeCourse({ ...played, met: 5 })).toEqual(played)
  })

  it('has no reviews, and tunes on, in a save from before them', () => {
    const { reviews: _, tune: __, ...before } = played
    const state = { ...defaultState(), course: before }
    const expected = { ...played, reviews: {}, tune: true }
    expect(migrateState(JSON.parse(JSON.stringify(state))).course).toEqual(
      expected,
    )
    const file = JSON.stringify({
      kind: 'playingchord-backup',
      exportedAt: '2026-12-23T10:00:00.000Z',
      state,
    })
    const backup = parseBackup(file)
    expect(backup.ok && backup.state.course).toEqual(expected)
  })

  it('drops what can’t be right and keeps the rest', () => {
    expect(
      sanitizeCourse({
        place: 'no-such-lesson',
        fresh: 'x',
        tempos: {
          'straight-beat': 80,
          twist: -4,
          'oom-pah': 0.5,
          nonsense: 60,
          reggae: '70',
        },
        solidDays: {
          twist: ['2026-12-20', 'yesterday', '2026-12-20'],
          nonsense: ['2026-12-20'],
        },
        reviews: {
          twist: { due: '2026-12-20', days: 4, piece: 7, slipped: 'x' },
          reggae: { due: 'soon', days: 2 },
          'c-family': { due: '2026-12-20', days: 0.5 },
          nonsense: { due: '2026-12-20', days: 2 },
          'oom-pah': null,
        },
        tune: 'x',
      }),
    ).toEqual({
      place: null,
      fresh: [],
      tempos: { 'straight-beat': 80 },
      solidDays: { twist: ['2026-12-20'] },
      reviews: { twist: { due: '2026-12-20', days: 4 } },
      tune: true,
    })
    for (const garbage of [undefined, null, 4, 'x', []]) {
      expect(sanitizeCourse(garbage)).toEqual(EMPTY_COURSE)
    }
  })

  it('writes through, and touches nothing else', () => {
    const browser = fakeBrowser({
      [STATE_STORAGE_KEY]: JSON.stringify(olderSave()),
    })
    const saved = new PersistedCourse(
      new AppStorage(browser.open()),
      () => '2026-12-23',
    )
    saved.watch('half-beat-bounce')
    saved.watch('oom-pah')
    saved.unwatch('1-5-123')
    saved.setTempo('half-beat-bounce', 70)
    saved.addSolidDay('half-beat-bounce')
    saved.reviewed('half-beat-bounce', { clean: true, piece: 'one-four-five' })
    saved.learned('half-beat-bounce')
    saved.setTune(false)
    const { course, ...rest } = new AppStorage(browser.open()).state
    expect(course).toEqual({
      place: 'half-beat-bounce',
      fresh: [],
      tempos: { 'half-beat-bounce': 70 },
      solidDays: { 'half-beat-bounce': ['2026-12-23'] },
      reviews: {
        'half-beat-bounce': {
          due: '2026-12-24',
          days: 1,
          piece: 'one-four-five',
        },
      },
      tune: false,
    })
    expect(rest).toEqual(migrateRest())
  })
})

function migrateRest() {
  const { course: _, ...rest } = migrateState(olderSave())
  return rest
}
