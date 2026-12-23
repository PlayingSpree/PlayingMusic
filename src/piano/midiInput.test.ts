import { afterEach, describe, expect, it, vi } from 'vitest'
import * as sound from '../shared/audio/playNotes'
import { connectPiano } from './midiInput'
import { courseStore } from './store/courseStore'
import { midiStore } from './store/midiStore'
import { piecesStore, type OpenPiece } from './store/piecesStore'
import { practiceStore } from './store/practiceStore'
import { readingStore } from './store/readingStore'

afterEach(() => {
  vi.restoreAllMocks()
  midiStore.setState({ heldNotes: new Set(), activeDeviceId: null })
  piecesStore.setState({ open: null, listening: false })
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
    const course = vi
      .spyOn(courseStore.getState(), 'onHeldChange')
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
    expect(course.mock.calls.map(([held]) => [held])).toEqual(
      reading.mock.calls,
    )
    hold(60)
    expect(heard).toHaveLength(4)
    stop()
  })

  it('stops the hand a piece leaves out with the keyboard, but not Listen', () => {
    const silence = vi.spyOn(sound, 'silenceNotes').mockImplementation(() => {})
    const stop = connectPiano(() => false)
    const unplug = () => {
      midiStore.setState({ activeDeviceId: 'piano' })
      silence.mockClear()
      midiStore.setState({ activeDeviceId: null })
      return silence.mock.calls.length
    }
    expect(unplug()).toBe(0)
    piecesStore.setState({ open: {} as OpenPiece })
    expect(unplug()).toBe(1)
    piecesStore.setState({ listening: true })
    expect(unplug()).toBe(0)
    stop()
  })
})
