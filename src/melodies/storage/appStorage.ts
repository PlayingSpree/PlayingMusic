// The melodies side's persisted-state holder: loads and migrates once at
// construction, then serves reads from memory and writes through on every
// update (shared/savedState.ts). Pure TS — the key-value backend is injected
// (localStorage in the app, a Map in tests).

import { PLAYINGMELODIES_KEY } from '../../shared/appState'
import { loadSaved, type KeyValueStore } from '../../shared/kv'
import { SavedState } from '../../shared/savedState'
import { migrateState } from './migrate'
import { STATE_STORAGE_KEY, type PersistedState } from './schema'

export type { KeyValueStore }

export class AppStorage extends SavedState<PersistedState> {
  constructor(kv: KeyValueStore) {
    super(
      kv,
      STATE_STORAGE_KEY,
      migrateState(loadSaved(kv, STATE_STORAGE_KEY, PLAYINGMELODIES_KEY)),
      migrateState,
    )
  }
}
