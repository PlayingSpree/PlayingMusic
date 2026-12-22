// The ONLY place that touches window.localStorage (DESIGN.md §4) — every
// storage module takes a KeyValueStore. All failures (privacy mode, quota, no
// window at all) degrade to in-memory-only operation.

export interface KeyValueStore {
  get(key: string): string | null
  // false when the write failed (quota, privacy mode) — persistence is then
  // best-effort for the session, but the app keeps working from memory.
  set(key: string, value: string): boolean
  // Calls back when another window may have written `key`. Optional: a write
  // looks for itself anyway (savedState.ts), this only makes it sooner.
  onChange?(key: string, listener: () => void): void
}

export const localStorageKV: KeyValueStore = {
  get(key) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value)
      return true
    } catch {
      return false
    }
  },
  onChange(key, listener) {
    if (typeof window === 'undefined') return
    window.addEventListener('storage', (event) => {
      if (event.key === key) listener()
    })
    // A window frozen in the background can miss the event.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') listener()
    })
  },
}

export function parseJson(raw: string | null): unknown {
  if (raw === null) return undefined
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

// A side's saved state: its own key, or — while that key has never been
// written — the one the separate app it came from used (§4). The old key is
// only ever read, so the old app keeps working from its own copy.
export function loadSaved(
  kv: KeyValueStore,
  key: string,
  previousKey: string,
): unknown {
  return parseJson(kv.get(key) ?? kv.get(previousKey))
}
