// Files too big for localStorage (DESIGN.md §4), by id, in IndexedDB: a full
// localStorage would stop progress from saving. The only place that touches it;
// whatever keeps files takes a FileStore. A failure rejects.

export interface FileStore {
  get(id: string): Promise<Uint8Array<ArrayBuffer> | null>
  // All of them or none.
  put(files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>): Promise<void>
  remove(ids: readonly string[]): Promise<void>
}

const DATABASE = 'playingmusic'
const VERSION = 1

export function indexedDBFiles(storeName: string): FileStore {
  let opened: Promise<IDBDatabase> | null = null

  const open = (): Promise<IDBDatabase> => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, VERSION)
      request.onupgradeneeded = () =>
        request.result.createObjectStore(storeName)
      request.onerror = () => reject(request.error ?? new Error('No storage'))
      request.onsuccess = () => {
        const db = request.result
        // A newer version in another window needs this one out of the way, and
        // the browser may close it by itself (iOS, after a while in the
        // background). Either way the next use opens it again.
        db.onversionchange = () => {
          db.close()
          opened = null
        }
        db.onclose = () => {
          opened = null
        }
        resolve(db)
      }
    }).catch((error: unknown) => {
      opened = null
      throw error
    })
    return opened
  }

  // Runs `work` in one transaction, which lands whole or not at all.
  const within = async <T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T> | void,
  ): Promise<T | undefined> => {
    const begin = async () => (await open()).transaction(storeName, mode)
    // iOS can drop the connection without a word, and says so only here.
    const transaction = await begin().catch(() => {
      opened = null
      return begin()
    })
    return new Promise((resolve, reject) => {
      const request = work(transaction.objectStore(storeName))
      transaction.oncomplete = () => resolve(request?.result)
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('Not saved'))
    })
  }

  return {
    async get(id) {
      const found = await within<unknown>('readonly', (store) => store.get(id))
      return found instanceof ArrayBuffer ? new Uint8Array(found) : null
    },
    async put(files) {
      await within('readwrite', (store) => {
        for (const [id, bytes] of files) store.put(bytes.slice().buffer, id)
      })
    },
    async remove(ids) {
      await within('readwrite', (store) => {
        for (const id of ids) store.delete(id)
      })
    },
  }
}
