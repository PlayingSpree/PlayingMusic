import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser, fakeFiles } from '../../shared/testing'
import type { WrittenPiece } from '../practice/pieces'
import { written } from '../practice/pieces/testing'
import { PiecesStorage } from '../storage'
import { createPiecesStore } from './piecesStore'

const XML = new TextEncoder().encode('<score-partwise/>')
const BARS = [
  { at: 0, tempo: 60, fifths: 0 },
  { at: 1, tempo: 60, fifths: 0 },
]
const PIANO = { name: 'Piano', staves: 2 }
const TUNE: WrittenPiece = {
  notes: [
    written({ at: 0, midi: 60 }),
    written({ at: 0.25, midi: 62 }),
    written({ at: 1, midi: 64 }),
  ],
  bars: BARS,
  parts: [PIANO],
}
const HIGH: WrittenPiece = {
  ...TUNE,
  notes: [written({ at: 0, midi: 84 }), written({ at: 0.25, midi: 91 })],
}
const DUET: WrittenPiece = {
  notes: [
    written({ at: 0, midi: 76, part: 0 }),
    written({ at: 0, midi: 60, part: 1 }),
  ],
  bars: BARS,
  parts: [{ name: 'Violin', staves: 1 }, PIANO],
}

function setup(
  accepts = () => true,
  whenAudible = (start: () => void) => start(),
) {
  const saved = new PiecesStorage(fakeBrowser().open())
  const files = fakeFiles(accepts)
  const play = vi.fn()
  const silence = vi.fn()
  let day = 0
  let clock = 0
  const store = createPiecesStore({
    saved,
    files,
    play,
    silence,
    whenAudible,
    now: () => (clock += 200),
    today: () => ++day,
  })
  const state = () => store.getState()
  const add = async (name: string, piece = TUNE) => {
    const id = await state().add(name, XML, piece)
    if (id === null) throw new Error('not added')
    return id
  }
  const open = async (piece = TUNE) => {
    const id = await add('Tune', piece)
    await state().openPiece(id)
    state().drawn(piece)
    return id
  }
  const hold = (...keys: number[]) => state().onHeldChange(new Set(keys))
  return { saved, files, play, silence, state, add, open, hold }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('the pieces', () => {
  it('adds and removes them with their files', async () => {
    const { state, files, add, saved } = setup()
    const id = await add('Waltz')
    expect(state().pieces).toMatchObject([
      { id, name: 'Waltz', bars: 2, parts: 1, part: null },
    ])
    expect(files.data.get(id)).toEqual(XML)
    await state().remove(id)
    expect(state().pieces).toEqual([])
    expect(saved.state.pieces).toEqual([])
    expect(files.data.size).toBe(0)
  })

  it('replaces the one with the same name, in its place', async () => {
    const { state, add } = setup()
    const id = await add('Duet', DUET)
    await state().openPiece(id)
    state().drawn(DUET)
    state().pickPart(1)
    expect(await add('duet', DUET)).toBe(id)
    expect(state().pieces).toMatchObject([{ name: 'Duet', part: 1 }])
    await add('Duet', TUNE)
    expect(state().pieces).toMatchObject([{ id, parts: 1, part: null }])
  })

  it('adds nothing the browser has no room for', async () => {
    const { state } = setup(() => false)
    expect(await state().add('Waltz', XML, TUNE)).toBeNull()
    expect(state().pieces).toEqual([])
  })

  it('puts the last opened on top', async () => {
    const { state, add } = setup()
    const first = await add('First')
    await add('Second')
    expect(state().pieces.map((p) => p.name)).toEqual(['Second', 'First'])
    await state().openPiece(first)
    expect(state().pieces.map((p) => p.name)).toEqual(['First', 'Second'])
  })
})

describe('an open piece', () => {
  it('starts at its first note and waits', async () => {
    const { state, open, hold } = setup()
    await open()
    const at = () => state().open?.session?.follow
    hold(60)
    expect(at()).toMatchObject({ position: 1, slips: 0 })
    hold(61)
    expect(at()).toMatchObject({ position: 1, slips: 1, wrong: [61] })
    hold()
    hold(62)
    hold(64)
    expect(at()?.done).toBe(true)
    state().restart()
    expect(at()).toMatchObject({ position: 0, done: false })
    state().close()
    expect(state().open).toBeNull()
    hold(60)
  })

  it('says when the file is gone, or was never a score', async () => {
    const { state, files, add } = setup()
    const id = await add('Waltz')
    files.data.set(id, new TextEncoder().encode('https://example.com/a.xml'))
    await state().openPiece(id)
    expect(state().open).toMatchObject({ content: null, problem: 'unreadable' })
    files.data.clear()
    await state().openPiece(id)
    expect(state().open).toMatchObject({ content: null, problem: 'missing' })
  })

  it('asks once which instrument is the piano', async () => {
    const { state, open } = setup()
    const id = await open(DUET)
    expect(state().open).toMatchObject({ asks: 'part', session: null })
    state().pickPart(1)
    const spots = () => state().open?.session?.spots
    expect(spots()?.map((s) => s.notes.map((n) => n.midi))).toEqual([[60]])
    state().close()
    await state().openPiece(id)
    state().drawn(DUET)
    expect(state().open?.asks).toBeNull()
    expect(spots()).toHaveLength(1)
  })

  it('asks once for the keyboard, and plays what is past it', async () => {
    const { state, open, hold, play } = setup()
    await open(HIGH)
    expect(state().open).toMatchObject({ asks: 'keyboard', session: null })
    state().pickKeyboard(49)
    expect(state().keyboard).toBe(49)
    hold(84)
    expect(state().open?.session?.follow.done).toBe(true)
    expect(play).toHaveBeenCalledTimes(1)
    expect(play.mock.calls[0]?.[0]).toMatchObject([{ midi: 91, atMs: 1000 }])
    state().close()
    state().pickKeyboard(61)
    await open(HIGH)
    expect(state().open?.asks).toBeNull()
    expect(state().open?.session?.spots).toHaveLength(2)
  })

  it('plays the piece until it is over, stopped, or a key goes down', async () => {
    const { state, open, hold, play, silence } = setup()
    await open()
    state().listen()
    expect(state().listening).toBe(true)
    expect(play.mock.calls[0]?.[0]).toHaveLength(3)
    vi.advanceTimersByTime(4000)
    expect(state().listening).toBe(true)
    vi.advanceTimersByTime(2000)
    expect(state().listening).toBe(false)
    state().listen()
    silence.mockClear()
    state().listen()
    expect(state().listening).toBe(false)
    expect(silence).toHaveBeenCalled()
    state().listen()
    hold(60)
    expect(state().listening).toBe(false)
    expect(state().open?.session?.follow.position).toBe(1)
  })

  it('waits for the sound to be let out, unless stopped by then', async () => {
    const waiting: (() => void)[] = []
    const { state, open, play } = setup(undefined, (go) => waiting.push(go))
    await open()
    state().listen()
    state().listen()
    state().listen()
    vi.advanceTimersByTime(60_000)
    expect(state().listening).toBe(true)
    expect(play).not.toHaveBeenCalled()
    waiting.forEach((go) => go())
    expect(play).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(6000)
    expect(state().listening).toBe(false)
  })
})
