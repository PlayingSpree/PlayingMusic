// One saved key held in memory (DESIGN.md §4): reads come from memory, every
// update writes through. Another window of the app may be writing the same key,
// so an update starts from what is saved now rather than from this window's
// copy, and `onAdopt` tells the stores built on it when the other's changes
// came in. Pure TS over an injected KeyValueStore.

import { parseJson, type KeyValueStore } from './kv'

export class SavedState<T extends { version: number }> {
  private readonly kv: KeyValueStore
  private readonly key: string
  private readonly read: (raw: unknown) => T
  private readonly listeners: (() => void)[] = []
  private current: T
  // The key's text as last read or written here; anything else in it is
  // another window's.
  private seen: string | null
  // The key holds a newer version's data: a window left open across an update.
  // Reading it would reset it, so this window stops saving instead.
  private outdated = false

  constructor(
    kv: KeyValueStore,
    key: string,
    initial: T,
    read: (raw: unknown) => T,
  ) {
    this.kv = kv
    this.key = key
    this.read = read
    this.current = initial
    this.seen = kv.get(key)
    // Persist the loaded (migrated, taken-over) shape immediately.
    this.persist()
    kv.onChange?.(key, () => this.refresh())
  }

  get state(): T {
    return this.current
  }

  update(mutate: (state: T) => T): void {
    this.refresh()
    this.current = mutate(this.current)
    this.persist()
  }

  // Swaps in a whole new state (a backup restore). Returns whether the write
  // landed — the caller reloads the page only then, since the stores hold
  // copies taken at startup.
  replace(state: T): boolean {
    this.refresh()
    this.current = state
    return this.persist()
  }

  // Called after another window's changes replaced this one's copy.
  onAdopt(listener: () => void): void {
    this.listeners.push(listener)
  }

  // Takes over what another window saved, if anything. A cleared or garbled
  // key is no reason to drop good state: the next write puts it back.
  refresh(): void {
    const text = this.kv.get(this.key)
    if (text === null || text === this.seen) return
    const raw = parseJson(text)
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return
    this.seen = text
    const { version } = raw as { version?: unknown }
    this.outdated =
      typeof version === 'number' && version > this.current.version
    if (this.outdated) return
    this.current = this.read(raw)
    for (const listener of this.listeners) listener()
  }

  private persist(): boolean {
    if (this.outdated) return false
    const text = JSON.stringify(this.current)
    if (!this.kv.set(this.key, text)) return false
    this.seen = text
    return true
  }
}
