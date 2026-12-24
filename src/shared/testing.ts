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

// Test-only: every field of a saved value, as paths ('pieces[].choices.pace'),
// the items of a list taken together, sorted. What the saved-shape tests
// record beside each key's version (DESIGN.md §4).
export function fieldPaths(value: unknown): string[] {
  const paths = new Set<string>()
  const walk = (item: unknown, path: string) => {
    if (Array.isArray(item)) {
      if (item.length === 0) paths.add(`${path}[]`)
      for (const each of item) walk(each, `${path}[]`)
    } else if (
      typeof item === 'object' &&
      item !== null &&
      Object.keys(item).length > 0
    ) {
      for (const [key, each] of Object.entries(item)) {
        walk(each, path === '' ? key : `${path}.${key}`)
      }
    } else {
      paths.add(path)
    }
  }
  walk(value, '')
  return [...paths].sort()
}
