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

describe('finger numbers', () => {
  const fingers = ({ saved }: ReturnType<typeof setup>) =>
    saved.state.pieces[0]?.fingers
  const ringed = ({ state }: ReturnType<typeof setup>) =>
    state().open?.ringed?.midi

  it('are saved at once, and the ring moves on', async () => {
    const app = setup()
    await app.open()
    app.state().ringNote(TUNE.notes[0]!)
    app.state().putFinger(1)
    expect(fingers(app)).toEqual([
      { bar: 0, at: 0, hand: 'right', midi: 60, finger: 1 },
    ])
    expect(ringed(app)).toBe(62)
    app.state().putFinger(2)
    app.state().moveRing(-1)
    app.state().putFinger(3)
    expect(fingers(app)?.map(({ finger }) => finger)).toEqual([1, 3])
    // At the last note it stays.
    app.state().putFinger(4)
    expect(ringed(app)).toBe(64)
    app.state().putFinger(null)
    expect(ringed(app)).toBe(64)
    expect(fingers(app)).toHaveLength(2)
  })

  it('leave no trace once all are gone', async () => {
    const app = setup()
    await app.open()
    app.state().ringNote(TUNE.notes[2]!)
    app.state().putFinger(1)
    app.state().putFinger(null)
    expect(fingers(app)).toBeUndefined()
  })

  it('let nothing played count until they are done', async () => {
    const app = setup()
    await app.open()
    const at = () => app.state().open?.session?.follow
    app.hold(60)
    app.hold()
    app.state().ringNote(TUNE.notes[0]!)
    const before = at()
    app.hold(61)
    app.hold(62)
    app.state().ringNote(null)
    expect(at()).toEqual(before)
    // Still down from before, so it is no note yet.
    app.hold(62, 40)
    expect(at()).toMatchObject({ position: 1, slips: 1 })
    app.hold()
    app.hold(62)
    expect(at()).toMatchObject({ position: 2 })
  })

  it('hold back the map after the last note, but keep it', async () => {
    const app = setup()
    await app.open()
    for (const key of [60, 62, 64]) {
      app.hold(key)
      app.hold()
    }
    app.state().ringNote(TUNE.notes[0]!)
    vi.advanceTimersByTime(10_000)
    expect(app.state().open).toMatchObject({ map: null, ringed: { midi: 60 } })
    app.state().ringNote(null)
    vi.advanceTimersByTime(10_000)
    expect(app.state().open?.map).not.toBeNull()
  })

  it('stop the music, and End leaves them', async () => {
    const app = setup()
    await app.open()
    app.hold(60)
    app.hold()
    app.state().listen()
    app.state().ringNote(TUNE.notes[0]!)
    expect(app.state().listening).toBe(false)
    expect(app.state().end()).toBe(true)
    expect(app.state().open?.ringed).toBeNull()
  })

  it('stay with a new file, and say what is lost until it is played', async () => {
    const app = setup()
    const id = await app.open()
    app.state().ringNote(TUNE.notes[0]!)
    for (const finger of [1, 2, 3] as const) app.state().putFinger(finger)
    app.state().close()

    // A bar ahead of it, and its second note another one.
    const later = {
      ...TUNE,
      bars: [0, 1, 2].map((at) => ({ at, tempo: 60, fifths: 0 })),
      notes: [50, 60, 61, 64].map((midi, i) =>
        written({ at: [0, 1, 1.25, 2][i]!, midi }),
      ),
    }
    await app.state().add('Tune', XML, later, TUNE)
    expect(fingers(app)).toMatchObject([
      { bar: 1, midi: 60, finger: 1 },
      { bar: 2, midi: 64, finger: 3 },
    ])
    const kept = () => app.state().open?.kept
    for (let i = 0; i < 2; i++) {
      await app.state().openPiece(id)
      app.state().drawn(later)
      expect(kept()).toEqual({ kept: 2, of: 3 })
    }
    // Any key, though it be no note of the piece.
    app.hold(100)
    expect(kept()).toBeNull()

    // Nothing to say when all of them stay.
    await app.state().add('Tune', XML, later, later)
    await app.state().openPiece(id)
    expect(kept()).toBeNull()
    expect(fingers(app)).toHaveLength(2)
  })
})
