// Migration into the current schema version (PIANO.md §8) — the hook
// exists from the first persisted byte so stats-format churn stays cheap.

import {
  defaultState,
  sanitizeStateV1,
  sanitizeStateV2,
  SCHEMA_VERSION,
  type PersistedState,
  type PersistedStateV1,
} from './schema'
import { emptySongsByEar } from '../practice'
import { emptyCourse } from './course'
import { emptyReading } from './reading'

// v1 → v2: unlock progress (§5) starts empty — every preset opens at the
// initial unlock count on first use; the lifetime best combo streak (also
// new in v2) starts at 0, same as a fresh install — and so does everything
// v2 gained with scales, since a v1 state is chords-only.
export function migrateV1ToV2(state: PersistedStateV1): PersistedState {
  return {
    ...state,
    version: SCHEMA_VERSION,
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

// `raw` is the parsed value at STATE_STORAGE_KEY. Version upgrades chain
// here (v1 → v2 → … before the final sanitize) as the schema evolves. An
// unrecognized version — i.e. a *newer* build's state read by an older one —
// resets to defaults: downgrades are rare for a static site and stats are
// re-earnable, so no forward-compatibility machinery is warranted.
export function migrateState(raw: unknown): PersistedState {
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const state = raw as Record<string, unknown>
    if (state.version === SCHEMA_VERSION) return sanitizeStateV2(state)
    if (state.version === 1) return migrateV1ToV2(sanitizeStateV1(state))
  }
  return defaultState()
}
