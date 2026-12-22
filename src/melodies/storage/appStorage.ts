// The melodies side's persisted-state holder: loads and migrates once at
// construction, then serves reads from memory and writes through on every
// update. Pure TS — the key-value backend is injected (localStorage in the
// app, a Map in tests).

import { PLAYINGMELODIES_KEY } from '../../shared/appState'
import { loadSaved, type KeyValueStore } from '../../shared/kv'
import { migrateState } from './migrate'
import { STATE_STORAGE_KEY, type PersistedState } from './schema'

export type { KeyValueStore }

export class AppStorage {
  private readonly kv: KeyValueStore
  private current: PersistedState

  constructor(kv: KeyValueStore) {
    this.kv = kv
    this.current = migrateState(
      loadSaved(kv, STATE_STORAGE_KEY, PLAYINGMELODIES_KEY),
    )
    // Persist the migrated shape immediately.
    this.persist()
  }

  get state(): PersistedState {
    return this.current
  }

  update(mutate: (state: PersistedState) => PersistedState): void {
    this.current = mutate(this.current)
    this.persist()
  }

  // Swaps in a whole new state (a backup restore). Returns whether the write
  // landed — the caller reloads the page only then, since the stores hold
  // copies taken at startup.
  replace(state: PersistedState): boolean {
    this.current = state
    return this.persist()
  }

  private persist(): boolean {
    return this.kv.set(STATE_STORAGE_KEY, JSON.stringify(this.current))
  }
}
