// What Melodies saves, field by field, under its version. A window still on an
// older build, and an older build restoring a backup, can tell a newer state
// only by its version (DESIGN.md §4): a field added without moving it is saved
// back or restored without it. So the shape is recorded here with its version,
// and a shape that changes alone fails.

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SESSION_OPTIONS,
  DEFAULT_SETTINGS,
  emptyStatsMap,
} from '../practice'
import { fieldPaths } from '../../shared/testing'
import { migrateState } from './migrate'
import { defaultState, SCHEMA_VERSION, type PersistedState } from './schema'

const tally = {
  answered: 20,
  correct: 17,
  activeMs: 300_000,
  rightTimeMs: 20_000,
  rightTimed: 16,
  passed: 1,
}

// Every field Melodies saves, each with something in it.
const melodies: PersistedState = {
  ...defaultState(),
  settings: { ...DEFAULT_SETTINGS, register: 2 },
  presetStats: {
    major: {
      ...emptyStatsMap(),
      4: { outcomes: [true, false], speedTimesMs: [1_200] },
    },
  },
  confusions: [{ preset: 'major', played: 4, tapped: 5 }],
  presetProgress: {
    major: { unlockedCount: 3, passed: [0, 7], melodyOutcomes: [true] },
  },
  totals: {
    major: {
      notes: { sessions: 3, answered: 60, correct: 51, activeMs: 540_000 },
    },
  },
  dailyRecords: {
    '2026-12-22': {
      date: '2026-12-22',
      activeMinutes: 4.5,
      tallies: { major: { notes: tally } },
    },
  },
  lastOptions: { ...DEFAULT_SESSION_OPTIONS, mode: 'speed', tonicLock: 7 },
}

describe('the saved shape', () => {
  it('at its version', () => {
    // Nothing in the example is lost on the way, or the shape would miss it.
    const saved = migrateState(JSON.parse(JSON.stringify(melodies)))
    expect(saved).toEqual(melodies)
    expect(
      { version: SCHEMA_VERSION, fields: fieldPaths(saved) },
      'the saved shape changed: if a field was added, bump SCHEMA_VERSION and add a migration (migrate.ts), then record the new shape below',
    ).toEqual({ version: 3, fields: MELODIES_V3 })
  })
})

// The shape at the version above. A bump records the new one in its place.
const MELODIES_V3 = [
  'confusions[].played',
  'confusions[].preset',
  'confusions[].tapped',
  'dailyRecords.2026-12-22.activeMinutes',
  'dailyRecords.2026-12-22.date',
  'dailyRecords.2026-12-22.tallies.major.notes.activeMs',
  'dailyRecords.2026-12-22.tallies.major.notes.answered',
  'dailyRecords.2026-12-22.tallies.major.notes.correct',
  'dailyRecords.2026-12-22.tallies.major.notes.passed',
  'dailyRecords.2026-12-22.tallies.major.notes.rightTimeMs',
  'dailyRecords.2026-12-22.tallies.major.notes.rightTimed',
  'lastOptions.length.count',
  'lastOptions.length.kind',
  'lastOptions.melodyLength',
  'lastOptions.mode',
  'lastOptions.tempo',
  'lastOptions.tonicChangeEvery',
  'lastOptions.tonicLock',
  'presetProgress.major.melodyOutcomes[]',
  'presetProgress.major.passed[]',
  'presetProgress.major.unlockedCount',
  'presetStats.major.0.outcomes[]',
  'presetStats.major.0.speedTimesMs[]',
  'presetStats.major.1.outcomes[]',
  'presetStats.major.1.speedTimesMs[]',
  'presetStats.major.10.outcomes[]',
  'presetStats.major.10.speedTimesMs[]',
  'presetStats.major.11.outcomes[]',
  'presetStats.major.11.speedTimesMs[]',
  'presetStats.major.2.outcomes[]',
  'presetStats.major.2.speedTimesMs[]',
  'presetStats.major.3.outcomes[]',
  'presetStats.major.3.speedTimesMs[]',
  'presetStats.major.4.outcomes[]',
  'presetStats.major.4.speedTimesMs[]',
  'presetStats.major.5.outcomes[]',
  'presetStats.major.5.speedTimesMs[]',
  'presetStats.major.6.outcomes[]',
  'presetStats.major.6.speedTimesMs[]',
  'presetStats.major.7.outcomes[]',
  'presetStats.major.7.speedTimesMs[]',
  'presetStats.major.8.outcomes[]',
  'presetStats.major.8.speedTimesMs[]',
  'presetStats.major.9.outcomes[]',
  'presetStats.major.9.speedTimesMs[]',
  'settings.alternateEvery',
  'settings.droneVolume',
  'settings.feedbackBelow',
  'settings.feedbackCorrect',
  'settings.feedbackResolve',
  'settings.feedbackSound',
  'settings.feedbackWrong',
  'settings.keyCue',
  'settings.register',
  'settings.resolveDirection',
  'totals.major.notes.activeMs',
  'totals.major.notes.answered',
  'totals.major.notes.correct',
  'totals.major.notes.sessions',
  'version',
]
