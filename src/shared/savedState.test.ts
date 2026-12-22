import { describe, expect, it } from 'vitest'
import type { KeyValueStore } from './kv'
import { SavedState } from './savedState'
import { fakeBrowser } from './testing'

interface Counts {
  version: number
  a: number
  b: number
}

const KEY = 'counts'
const EMPTY: Counts = { version: 1, a: 0, b: 0 }

function open(kv: KeyValueStore): SavedState<Counts> {
  const raw = kv.get(KEY)
  const read = (saved: unknown) => ({ ...EMPTY, ...(saved as Counts) })
  return new SavedState(kv, KEY, raw ? read(JSON.parse(raw)) : EMPTY, read)
}

describe('SavedState', () => {
  it('keeps what another window wrote when this one writes', () => {
    const { data, open: openWindow } = fakeBrowser()
    // Without the change event: a write has to look for itself.
    const silent = { ...openWindow(), onChange: undefined }
    const one = open(silent)
    const two = open(openWindow())
    two.update((s) => ({ ...s, a: 5 }))
    one.update((s) => ({ ...s, b: s.b + 1 }))
    expect(JSON.parse(data.get(KEY)!)).toEqual({ version: 1, a: 5, b: 1 })
  })

  it('takes over another window’s write as it lands, and says so', () => {
    const browser = fakeBrowser()
    const one = open(browser.open())
    const two = open(browser.open())
    const seen: number[] = []
    one.onAdopt(() => seen.push(one.state.a))
    two.update((s) => ({ ...s, a: 5 }))
    expect(seen).toEqual([5])
    one.update((s) => ({ ...s, b: 1 })) // its own write is no news
    expect(seen).toEqual([5])
  })

  it('leaves a newer version’s data alone', () => {
    const browser = fakeBrowser()
    const one = open(browser.open())
    const newer = JSON.stringify({ version: 2, everything: 'moved' })
    browser.open().set(KEY, newer)
    one.update((s) => ({ ...s, a: 1 }))
    expect(one.state.a).toBe(1) // still usable from memory
    expect(one.replace(EMPTY)).toBe(false)
    expect(browser.data.get(KEY)).toBe(newer)
  })

  it('keeps its own state over cleared or garbled data', () => {
    const browser = fakeBrowser()
    const one = open(browser.open())
    one.update((s) => ({ ...s, a: 3 }))
    browser.data.set(KEY, '{nope')
    one.update((s) => ({ ...s, b: 1 }))
    browser.data.delete(KEY)
    one.update((s) => ({ ...s, b: 2 }))
    expect(JSON.parse(browser.data.get(KEY)!)).toEqual({
      version: 1,
      a: 3,
      b: 2,
    })
  })

  it('works from memory when writes fail', () => {
    const full = open({ get: () => JSON.stringify(EMPTY), set: () => false })
    full.update((s) => ({ ...s, a: 1 }))
    full.update((s) => ({ ...s, a: s.a + 1 }))
    expect(full.state.a).toBe(2)
  })
})
