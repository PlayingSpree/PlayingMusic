// Test-only: one browser's saved data as two or more windows see it.

import type { FileStore } from './fileStore'
import type { KeyValueStore } from './kv'

export interface FakeBrowser {
  data: Map<string, string>
  // A window's own view. A write in one reaches the others the way
  // `storage` events do: never the window that wrote it.
  open(): KeyValueStore
}

export function fakeBrowser(initial: Record<string, string> = {}): FakeBrowser {
  const data = new Map(Object.entries(initial))
  const windows: Map<string, () => void>[] = []
  return {
    data,
    open() {
      const listeners = new Map<string, () => void>()
      windows.push(listeners)
      return {
        get: (key) => data.get(key) ?? null,
        set(key, value) {
          if (data.get(key) === value) return true
          data.set(key, value)
          for (const other of windows) {
            if (other !== listeners) other.get(key)?.()
          }
          return true
        },
        onChange: (key, listener) => void listeners.set(key, listener),
      }
    },
  }
}

// Test-only: files kept in memory, refusing to save on demand.
export function fakeFiles(
  accepts: () => boolean = () => true,
): FileStore & { data: Map<string, Uint8Array<ArrayBuffer>> } {
  const data = new Map<string, Uint8Array<ArrayBuffer>>()
  return {
    data,
    get: async (id) => data.get(id) ?? null,
    put: async (files) => {
      if (!accepts()) throw new Error('Full')
      for (const [id, bytes] of files) data.set(id, bytes)
    },
    remove: async (ids) => ids.forEach((id) => data.delete(id)),
  }
}
