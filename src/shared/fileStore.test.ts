import { afterEach, describe, expect, it, vi } from 'vitest'
import { indexedDBFiles } from './fileStore'

// Just enough of IndexedDB: connections that can be dead, over one set of files.
function fakeIndexedDB(alive: boolean[]) {
  const data = new Map<string, unknown>()
  const later = (fire: () => void) => void setTimeout(fire)
  const connect = (works: boolean) => ({
    transaction: () => {
      if (!works) throw new Error('Connection lost')
      const transaction: { oncomplete?: () => void } = {}
      later(() => transaction.oncomplete?.())
      return Object.assign(transaction, {
        objectStore: () => ({
          get: (id: string) => ({ result: data.get(id) }),
          put: (value: unknown, id: string) => data.set(id, value),
        }),
      })
    },
  })
  return {
    open: vi.fn(() => {
      const request: { onsuccess?: () => void } = {}
      later(() => request.onsuccess?.())
      return Object.assign(request, { result: connect(alive.shift() ?? true) })
    }),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('indexedDBFiles', () => {
  it('connects again when the browser has dropped the connection', async () => {
    const database = fakeIndexedDB([false, true])
    vi.stubGlobal('indexedDB', database)
    const files = indexedDBFiles('pieces')
    const bytes = new Uint8Array([1, 2, 3])
    await files.put(new Map([['a', bytes]]))
    expect(await files.get('a')).toEqual(bytes)
    expect(database.open).toHaveBeenCalledTimes(2)
  })

  it('rejects where there is none', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(indexedDBFiles('pieces').get('a')).rejects.toThrow()
  })
})
