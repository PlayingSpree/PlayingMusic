import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectPiano } from './midiInput'
import { midiStore } from './store/midiStore'
import { piecesStore } from './store/piecesStore'
import { practiceStore } from './store/practiceStore'
import { readingStore } from './store/readingStore'

afterEach(() => {
  vi.restoreAllMocks()
  midiStore.setState({ heldNotes: new Set() })
})

describe('connectPiano', () => {
  // Another window, or the other side, has the keyboard for a while.
  it('hears a key again that was let go while it wasn’t listening', () => {
    let elsewhere = false
    const heard: number[][] = []
    const hears = (held: ReadonlySet<number>) => void heard.push([...held])
    vi.spyOn(practiceStore.getState(), 'onHeldChange').mockImplementation(hears)
    const reading = vi
      .spyOn(readingStore.getState(), 'onHeldChange')
      .mockImplementation(() => {})
    const pieces = vi
      .spyOn(piecesStore.getState(), 'onHeldChange')
      .mockImplementation(() => {})
    const stop = connectPiano(() => elsewhere)
    const hold = (...notes: number[]) =>
      midiStore.setState({ heldNotes: new Set(notes) })
    hold(60, 64)
    elsewhere = true
    hold(64)
    hold(64, 67)
    hold(64)
    elsewhere = false
    hold(60, 64)
    // Down, then up unheard, then down: never the same set twice running.
    expect(heard).toEqual([[60, 64], [64], [60, 64]])
    expect(reading).toHaveBeenCalledTimes(3)
    expect(pieces.mock.calls).toEqual(reading.mock.calls)
    hold(60)
    expect(heard).toHaveLength(4)
    stop()
  })
})
