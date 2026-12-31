// Migration into the current schema version (PIANO.md §8) — the hook
// exists from the first persisted byte so stats-format churn stays cheap.

import {
  defaultState,
  sanitizeStateV1,
  sanitizeStateV2,
  sanitizeStateV3,
  sanitizeStateV4,
  sanitizeStateV5,
  sanitizeStateV6,
  SCHEMA_VERSION,
  type PersistedState,
  type PersistedStateV1,
  type PersistedStateV2,
  type PersistedStateV3,
  type PersistedStateV4,
  type PersistedStateV5,
} from './schema'
import { emptySongsByEar } from '../practice'
import { emptyCourse } from './course'
import { emptyReading } from './reading'
import { emptyRoutine } from './routine'

// v1 → v2: unlock progress (§5) starts empty — every preset opens at the
// initial unlock count on first use; the lifetime best combo streak (also
// new in v2) starts at 0, same as a fresh install — and so does everything
// v2 gained with scales, since a v1 state is chords-only.
export function migrateV1ToV2(state: PersistedStateV1): PersistedStateV2 {
  return {
    ...state,
    version: 2,
    presetProgress: {},
    bestComboStreak: 0,
    side: 'chords',
    scalePresetId: null,
    bestScaleComboStreak: 0,
    reading: emptyReading(),
    course: emptyCourse(),
    customProgressions: [],
    songsByEar: emptySongsByEar(),
    wrongNotes: {},
  }
}

// v2 → v3: everything carries over as it is. Only the number moved, so that a
// window still on a build from before it stops saving rather than dropping the
// fields it doesn't know (schema.ts, at SCHEMA_VERSION).
export function migrateV2ToV3(state: PersistedStateV2): PersistedStateV3 {
  return { ...state, version: 3 }
}

// v3 → v4: Theory (§6.12) starts with nothing practiced.
export function migrateV3ToV4(state: PersistedStateV3): PersistedStateV4 {
  return { ...state, version: 4, theory: {} }
}

// v4 → v5: the routine (§6.13) starts without a goal, so Home asks for one.
export function migrateV4ToV5(state: PersistedStateV4): PersistedStateV5 {
  return { ...state, version: 5, routine: emptyRoutine() }
}

// v5 → v6: Reading's No marks (§6.8) is off, as the sanitizer already has it.
export function migrateV5ToV6(state: PersistedStateV5): PersistedState {
  return { ...state, version: SCHEMA_VERSION }
}

const fromV4 = (state: PersistedStateV4) => migrateV5ToV6(migrateV4ToV5(state))
const fromV3 = (state: PersistedStateV3) => fromV4(migrateV3ToV4(state))
const fromV2 = (state: PersistedStateV2) => fromV3(migrateV2ToV3(state))

// `raw` is the parsed value at STATE_STORAGE_KEY. Version upgrades chain
// here (v1 → v2 → … before the final sanitize) as the schema evolves. An
// unrecognized version — i.e. a *newer* build's state read by an older one —
// resets to defaults: downgrades are rare for a static site and stats are
// re-earnable, so no forward-compatibility machinery is warranted.
export function migrateState(raw: unknown): PersistedState {
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const state = raw as Record<string, unknown>
    if (state.version === SCHEMA_VERSION) return sanitizeStateV6(state)
    if (state.version === 5) return migrateV5ToV6(sanitizeStateV5(state))
    if (state.version === 4) return fromV4(sanitizeStateV4(state))
    if (state.version === 3) return fromV3(sanitizeStateV3(state))
    if (state.version === 2) return fromV2(sanitizeStateV2(state))
    if (state.version === 1) {
      return fromV2(migrateV1ToV2(sanitizeStateV1(state)))
    }
  }
  return defaultState()
}
