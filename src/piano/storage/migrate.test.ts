import { describe, expect, it } from 'vitest'
import { migrateState } from './migrate'
import { defaultState, SCHEMA_VERSION } from './schema'

describe('migrateState', () => {
  it('returns defaults when nothing was ever persisted', () => {
    expect(migrateState(undefined)).toEqual(defaultState())
  })

  it('passes a valid current-version state through, sanitized', () => {
    const state = {
      ...defaultState(),
      comboStats: {
        '0:maj:any': {
          attempts: 2,
          firstTrySuccesses: 1,
          recentOutcomes: ['missed', 'first-try'],
          timeToCorrectMs: [4000, 1500],
        },
      },
      presetProgress: {
        'major-triads': {
          unlockedCount: 5,
          masteredIndices: [0, 2],
          setAsideIndices: [1],
        },
      },
      bestComboStreak: 7,
    }
    expect(migrateState(JSON.parse(JSON.stringify(state)))).toEqual(state)
  })

  it('upgrades a v1 state, keeping its data and adding empty progress', () => {
    const v1 = {
      ...defaultState(),
      version: 1,
      comboStats: {
        '0:maj:any': {
          attempts: 2,
          firstTrySuccesses: 1,
          recentOutcomes: ['missed', 'first-try'],
          timeToCorrectMs: [4000, 1500],
        },
      },
    } as Record<string, unknown>
    delete v1.presetProgress
    delete v1.bestComboStreak
    const state = migrateState(v1)
    expect(state.version).toBe(SCHEMA_VERSION)
    expect(state.comboStats).toEqual(v1.comboStats)
    expect(state.presetProgress).toEqual({})
    expect(state.bestComboStreak).toBe(0)
    // A v1 state is chords-only (§8).
    expect(state.side).toBe('chords')
    expect(state.scalePresetId).toBeNull()
    expect(state.bestScaleComboStreak).toBe(0)
  })

  it('keeps a v3 state whole, with nothing practiced in Theory', () => {
    const v3 = { ...defaultState(), version: 3, bestComboStreak: 7 } as Record<
      string,
      unknown
    >
    delete v3.theory
    expect(migrateState(v3)).toEqual({ ...defaultState(), bestComboStreak: 7 })
  })

  it('keeps a v4 state whole, with no goal in the routine yet', () => {
    const v4 = { ...defaultState(), version: 4, bestComboStreak: 7 } as Record<
      string,
      unknown
    >
    delete v4.routine
    expect(migrateState(v4)).toEqual({ ...defaultState(), bestComboStreak: 7 })
  })

  it('resets on an unrecognized (newer) version instead of guessing', () => {
    const newer = {
      version: SCHEMA_VERSION + 1,
      settings: { judgmentDelayMs: 750 },
    }
    expect(migrateState(newer)).toEqual(defaultState())
  })
})
