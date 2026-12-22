import { describe, expect, it } from 'vitest'
import { PLAYINGCHORD_KEY } from '../../shared/appState'
import { AppStorage, type KeyValueStore } from './appStorage'
import { defaultState, STATE_STORAGE_KEY } from './schema'

function fakeKV(
  initial: Record<string, string> = {},
  { failWrites = false } = {},
): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    get: (key) => data.get(key) ?? null,
    set(key, value) {
      if (failWrites) return false
      data.set(key, value)
      return true
    },
  }
}

describe('AppStorage', () => {
  it('starts from defaults and persists the versioned state immediately', () => {
    const kv = fakeKV()
    const storage = new AppStorage(kv)
    expect(storage.state).toEqual(defaultState())
    expect(JSON.parse(kv.data.get(STATE_STORAGE_KEY)!)).toEqual(defaultState())
  })

  it('takes over PlayingChord’s saved state, leaving the original alone', () => {
    const saved = JSON.stringify({ ...defaultState(), bestComboStreak: 9 })
    const kv = fakeKV({ [PLAYINGCHORD_KEY]: saved })
    const storage = new AppStorage(kv)
    expect(storage.state.bestComboStreak).toBe(9)
    storage.update((state) => ({ ...state, bestComboStreak: 12 }))
    expect(kv.data.get(PLAYINGCHORD_KEY)).toBe(saved)
    // From then on its own copy wins, whatever the old app goes on to do.
    expect(new AppStorage(kv).state.bestComboStreak).toBe(12)
  })

  it('survives corrupted JSON at the state key', () => {
    const kv = fakeKV({ [STATE_STORAGE_KEY]: '{not json' })
    expect(new AppStorage(kv).state).toEqual(defaultState())
  })

  it('update() persists and a fresh instance reads it back', () => {
    const kv = fakeKV()
    const first = new AppStorage(kv)
    first.update((state) => ({
      ...state,
      settings: { ...state.settings, judgmentDelayMs: 900 },
    }))
    const second = new AppStorage(kv)
    expect(second.state.settings.judgmentDelayMs).toBe(900)
  })

  it('replace() swaps the whole state and reports whether it landed', () => {
    const kv = fakeKV()
    const restored = { ...defaultState(), bestComboStreak: 42 }
    expect(new AppStorage(kv).replace(restored)).toBe(true)
    expect(new AppStorage(kv).state).toEqual(restored)

    const failing = new AppStorage(fakeKV({}, { failWrites: true }))
    expect(failing.replace(restored)).toBe(false)
  })
})
