// Practicing the hard bars of a piece (PIANO.md §6.9), through the store.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayedNote } from '../../shared/audio/notePlayer'
import { fakeBrowser, fakeFiles } from '../../shared/testing'
import { TOGETHER_MS } from '../practice/follow'
import type { WrittenPiece } from '../practice/pieces'
import { written } from '../practice/pieces/testing'
import { PiecesStorage } from '../storage'
import { createPiecesStore, LOOP_PAUSE_MS } from './piecesStore'

const XML = new TextEncoder().encode('<score-partwise/>')
const PIANO = { name: 'Piano', staves: 2 }
// Four bars, a second to the quarter: two notes in the right hand over one in
// the left, but the third bar begins with the left hand alone.
const RIGHT = [
  [60, 62],
  [64, 65],
  [67, 69],
  [71, 72],
]
const LEFT = [43, 45, 47, 48]
const PIECE: WrittenPiece = {
  notes: [
    ...RIGHT.flatMap(([a = 0, b = 0], bar) => [
      written({ at: bar + (bar === 2 ? 0.25 : 0), midi: a }),
      written({ at: bar + 0.5, midi: b }),
    ]),
    ...LEFT.map((midi, bar) =>
      written({ at: bar, midi, staff: 1, length: 0.5 }),
    ),
    written({ at: 3.75, midi: 50, staff: 1 }),
  ],
  bars: [0, 1, 2, 3].map((at) => ({ at, tempo: 60, fifths: 0 })),
  parts: [PIANO],
}
const WRONG = 61

async function setup(browser = fakeBrowser(), hasKeyboard = true) {
  const saved = new PiecesStorage(browser.open())
  const files = fakeFiles()
  const play = vi.fn<(notes: readonly PlayedNote[]) => void>()
  const store = createPiecesStore({
    saved,
    files,
    play,
    silence: () => {},
    whenAudible: (start) => start(),
    hasKeyboard: () => hasKeyboard,
    now: () => Date.now(),
  })
  const state = () => store.getState()
  const id = await state().add('Tune', XML, PIECE)
  if (id === null) throw new Error('not added')
  await state().openPiece(id)
  state().drawn(PIECE)
  const hold = (...keys: number[]) => state().onHeldChange(new Set(keys))
  // One key or chord after another, half a second each.
  const tap = (...keys: (number | number[])[]) => {
    for (const key of keys) {
      hold(...[key].flat())
      vi.advanceTimersByTime(300)
      hold()
      vi.advanceTimersByTime(200)
    }
  }
  const rest = () => vi.advanceTimersByTime(5000)
  const open = () => {
    const { open } = state()
    if (open === null) throw new Error('nothing open')
    return open
  }
  const follow = () => open().session?.follow
  const slips = () =>
    Object.fromEntries(
      (saved.state.pieces[0]?.marks ?? []).map((m) => [m.bar, m.slips]),
    )
  const heard = () =>
    play.mock.calls.map(([notes]) => notes.map((n) => [n.midi, n.atMs]))
  return {
    ...{ browser, saved, state, id, play, hold, tap, rest },
    ...{ open, follow, slips, heard },
  }
}

const BAR = [
  [[60, 43], 62],
  [[64, 45], 65],
  [47, 67, 69],
  [[71, 48], 72, 50],
] as (number | number[])[][]
const WHOLE = BAR.flat()

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('hands', () => {
  it('asks for the right one and plays the left as the band gets to it', async () => {
    const { state, tap, open, heard, play } = await setup()
    state().pickHands('right')
    expect(play).not.toHaveBeenCalled()
    tap(60)
    expect(heard()).toEqual([[[43, 0]]])
    tap(62)
    // The next bar's, not before it is reached.
    expect(heard()).toHaveLength(1)
    tap(64, 65)
    // Bar 3 begins without the right hand: it follows from the note before, at
    // the pace of the player, twice the written one at most half as much again.
    expect(heard().slice(1)).toEqual([
      [[45, 0]],
      [[47, expect.closeTo(2000 / 1.5)]],
    ])
    tap(67, 69, 71, 72)
    expect(open().session?.follow).toMatchObject({ done: true })
    expect(open().session?.spots).toHaveLength(8)
  })

  it('plays the start of a bar the hand comes in late on', async () => {
    const { state, heard, follow, tap } = await setup()
    state().pickHands('right')
    state().pickBars({ from: 2, to: 2 })
    expect(heard()).toEqual([[[47, LOOP_PAUSE_MS]]])
    expect(follow()?.position).toBe(0)
    tap(67)
    expect(follow()?.position).toBe(1)
  })

  it('takes back what it had still to play once the band is past it', async () => {
    const { state, tap, hold, heard } = await setup()
    // An offbeat in the left hand after the first note, and none on the second.
    state().drawn({
      ...PIECE,
      notes: [
        ...PIECE.notes.filter(({ staff }) => staff === 0),
        written({ at: 0.375, midi: 50, staff: 1 }),
      ],
    })
    state().pickHands('right')
    hold(60)
    expect(heard()).toEqual([[[50, 1500]]])
    vi.advanceTimersByTime(400)
    hold(62)
    expect(heard().slice(1)).toEqual([[]])
    // Nothing left to take back.
    tap(64)
    expect(heard()).toHaveLength(2)
  })

  it('stays silent without a keyboard to play on', async () => {
    const { state, play } = await setup(fakeBrowser(), false)
    state().pickHands('right')
    state().pickBars({ from: 2, to: 2 })
    expect(play).not.toHaveBeenCalled()
  })

  it('changes from the bar being played, and is remembered', async () => {
    const { state, tap, open, id, slips } = await setup()
    tap(...BAR[0]!, [64, 45], WRONG)
    state().pickHands('left')
    expect(open().session?.spots.map(({ bar }) => bar)).toEqual([1, 2, 3, 3])
    expect(slips()).toEqual({ 0: 0, 1: 1 })
    tap(45)
    expect(open().session?.follow.position).toBe(1)
    state().close()
    await state().openPiece(id)
    state().drawn(PIECE)
    expect(open().session).toMatchObject({ hands: 'left' })
    expect(open().session?.spots).toHaveLength(5)
  })

  it('leaves none out on a single staff', async () => {
    const { state, open } = await setup()
    const flat = { ...PIECE, parts: [{ name: 'Piano', staves: 1 }] }
    state().pickHands('left')
    state().drawn(flat)
    expect(open().session).toMatchObject({ hands: 'both' })
  })
})

describe('a loop', () => {
  it('goes around until stopped, after a breath', async () => {
    const { state, tap, follow, open } = await setup()
    state().pickBars({ from: 1, to: 1 })
    tap(...BAR[1]!)
    expect(follow()?.done).toBe(true)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(follow()).toMatchObject({ done: false, position: 0 })
    for (let i = 0; i < 5; i++) {
      tap(...BAR[1]!)
      vi.advanceTimersByTime(LOOP_PAUSE_MS)
    }
    expect(open().map).toBeNull()
    state().pickBars(null)
    expect(open().session?.spots).toHaveLength(10)
  })

  it('lets the player go straight on, first note and all', async () => {
    const { state, tap, hold, follow, slips } = await setup()
    state().pickBars({ from: 1, to: 1 })
    tap(...BAR[1]!)
    hold(WRONG)
    hold()
    expect(follow()?.done).toBe(true)
    hold(45, 64)
    expect(follow()).toMatchObject({ position: 1, slips: 0 })
    expect(slips()).toEqual({ 1: 0 })
    // The pause that was running doesn't start it over.
    vi.advanceTimersByTime(LOOP_PAUSE_MS * 2)
    expect(follow()?.position).toBe(1)
  })

  it('goes straight on from its first bar after changing hands further in', async () => {
    const { state, tap, hold, follow, open, slips } = await setup()
    state().pickBars({ from: 0, to: 1 })
    tap(...BAR[0]!)
    state().pickHands('right')
    tap(64, 65)
    // What this pass began with is no longer what comes first.
    hold(64)
    hold()
    expect(follow()?.done).toBe(true)
    hold(60)
    expect(open().session?.spots).toHaveLength(4)
    expect(follow()?.position).toBe(1)
    expect(slips()).toEqual({ 0: 0, 1: 0 })
  })

  it('has no start to play for who goes straight on past it', async () => {
    const { state, tap, hold, heard, follow } = await setup()
    state().pickHands('right')
    state().pickBars({ from: 2, to: 2 })
    tap(67, 69)
    const before = heard().length
    hold(67)
    expect(follow()?.position).toBe(1)
    expect(heard().slice(before).flat()).toEqual([])
  })

  it('waits for the app’s last note too', async () => {
    const { state, tap, follow } = await setup()
    state().pickHands('right')
    state().pickBars({ from: 3, to: 3 })
    tap(71, 72) // at 1.5 of the tempo, and a quarter of the left hand after it
    vi.advanceTimersByTime(LOOP_PAUSE_MS - 200)
    expect(follow()?.done).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(follow()?.position).toBe(0)
  })

  it('has nothing to wait for where the hand has no notes', async () => {
    const { state, open, tap, rest } = await setup()
    const alone = {
      ...PIECE,
      notes: PIECE.notes.filter((n) => n.bar !== 0 || n.staff === 1),
    }
    state().drawn(alone)
    state().pickHands('right')
    state().pickBars({ from: 0, to: 0 })
    expect(open().session?.spots).toEqual([])
    tap(60)
    rest()
    expect(open().map).toBeNull()
    expect(state().end()).toBe(false)
  })

  it('starts and ends on a note, and goes back to it', async () => {
    const { state, tap, hold, follow, open, heard } = await setup()
    state().pickBars({ from: 0, start: 0.5, to: 1, end: 0.5 })
    expect(open().session?.spots.map(({ at }) => at)).toEqual([0.5, 1])
    tap(62, [64, 45])
    expect(follow()?.done).toBe(true)
    // Straight on, with its own first note and not its bar's.
    hold(62)
    expect(follow()).toMatchObject({ position: 1, slips: 0 })
    hold()
    state().listen()
    expect(heard().at(-1)).toEqual([
      [62, 0],
      [64, 2000],
      [45, 2000],
    ])
  })

  it('marks a slip in a bar it has only a part of, but doesn’t clear it', async () => {
    const { state, tap, rest, slips } = await setup()
    state().pickBars({ from: 0, start: 0.5, to: 1 })
    tap(62, ...BAR[1]!)
    rest()
    expect(slips()).toEqual({ 1: 0 })
    tap(WRONG, 62, ...BAR[1]!)
    rest()
    for (let i = 0; i < 4; i++) {
      tap(62, ...BAR[1]!)
      rest()
    }
    expect(slips()).toEqual({ 0: 1, 1: 0 })
  })

  it('has the whole bar where only the other hand is cut', async () => {
    const { state, tap, rest, slips } = await setup()
    state().pickHands('right')
    // The third bar begins with the left hand alone.
    state().pickBars({ from: 2, start: 0.25, to: 2 })
    tap(67, 69)
    rest()
    expect(slips()).toEqual({ 2: 0 })
  })

  it('is remembered to the note', async () => {
    const { state, id, open } = await setup()
    const loop = { from: 0, start: 0.5, to: 1 }
    state().pickBars(loop)
    await state().openPiece(id)
    state().drawn(PIECE)
    expect(open().session?.bars).toEqual(loop)
    expect(open().session?.spots[0]?.at).toBe(0.5)
  })

  it('is what Listen plays, with both hands', async () => {
    const { state, heard, play, tap, follow } = await setup()
    state().pickHands('right')
    state().pickBars({ from: 1, to: 1 })
    state().listen()
    expect(heard().at(-1)).toEqual([
      [64, 0],
      [45, 0],
      [65, 2000],
    ])
    state().listen()
    // In the breath between two passes it isn't cut off by the next one.
    tap(64, 65)
    state().listen()
    const calls = play.mock.calls.length
    vi.advanceTimersByTime(LOOP_PAUSE_MS + 500)
    expect(state().listening).toBe(true)
    expect(play.mock.calls).toHaveLength(calls)
    expect(follow()?.position).toBe(0)
  })
})

describe('marks', () => {
  it('go after three clean passes, in a loop or in the whole piece', async () => {
    const { state, tap, rest, slips, open } = await setup()
    tap(...BAR[0]!, WRONG, ...BAR.slice(1).flat())
    expect(slips()).toEqual({ 0: 0, 1: 1, 2: 0, 3: 0 })
    rest()
    state().playAgain()
    tap(...WHOLE)
    rest()
    state().pickBars({ from: 1, to: 1 })
    tap(...BAR[1]!)
    rest()
    expect(slips()[1]).toBe(1)
    tap(...BAR[1]!)
    expect(slips()[1]).toBe(0)
    // The player's own loop goes on all the same.
    rest()
    expect(open().map).toBeNull()
  })

  it('come from a key brushed along with the last note as well', async () => {
    const { state, hold, tap, rest, slips, open } = await setup()
    state().pickBars({ from: 1, to: 1 })
    tap(64, WRONG, [64, 45])
    state().end()
    state().playNext()
    for (let i = 0; i < 2; i++) {
      tap(...BAR[1]!)
      rest()
    }
    tap([64, 45])
    hold(65)
    vi.advanceTimersByTime(30)
    hold(65, 66)
    expect(slips()[1]).toBe(2)
    // So the loop isn't over after all.
    rest()
    expect(open().map).toBeNull()
    // Later than that it is just a key between two passes.
    hold()
    tap([64, 45])
    hold(65)
    vi.advanceTimersByTime(200)
    hold(65, 66)
    expect(slips()[1]).toBe(2)
  })

  it('are saved as they come, and kept with another window’s', async () => {
    const { browser, tap, saved, id } = await setup()
    tap(WRONG)
    const there = new PiecesStorage(browser.open())
    expect(there.state.pieces[0]?.marks).toEqual([
      { bar: 0, slips: 1, clean: 0 },
    ])
    there.update((state) => ({
      ...state,
      pieces: state.pieces.map((piece) => ({
        ...piece,
        marks: [...(piece.marks ?? []), { bar: 3, slips: 4, clean: 1 }],
      })),
    }))
    tap(...BAR[0]!)
    expect(saved.state.pieces.find((p) => p.id === id)?.marks).toEqual([
      { bar: 0, slips: 1, clean: 0 },
      { bar: 3, slips: 4, clean: 1 },
    ])
  })
})

describe('the bar map', () => {
  // Slips in bars 2 and 3, then the map.
  const slipped = async () => {
    const all = await setup()
    const [one = [], two = [], ...others] = BAR
    all.tap(...one, WRONG, ...two, WRONG, ...others.flat())
    all.rest()
    return all
  }

  it('comes at the end with the worst bars, and a key starts them', async () => {
    const { open, tap, hold, follow, slips } = await slipped()
    expect(open().map).toEqual({ next: { from: 1, to: 2 } })
    hold(48)
    expect(open().map).toBeNull()
    expect(open().session?.bars).toEqual({ from: 1, to: 2 })
    // Neither that key nor the rest of its chord is the loop's first note.
    hold(48, 52, 55)
    expect(follow()).toMatchObject({ position: 0, slips: 0 })
    hold(48)
    vi.advanceTimersByTime(TOGETHER_MS)
    hold(48, 45, 64)
    expect(follow()).toMatchObject({ position: 1, slips: 0 })
    hold()
    expect(slips()).toMatchObject({ 1: 1, 2: 1 })
    tap(65, ...BAR[2]!)
    expect(follow()?.done).toBe(true)
  })

  it('has nothing to show when only the chord that started a loop was played', async () => {
    const { hold, state } = await slipped()
    hold(48)
    hold(48, 52)
    hold(52)
    hold()
    expect(state().end()).toBe(false)
  })

  it('takes no key that was down when it came up', async () => {
    const { tap, hold, open } = await setup()
    tap(...WHOLE.slice(0, -1))
    hold(50)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(open().map).toEqual({ next: null })
    hold(50, 60)
    expect(open().map).not.toBeNull()
    hold()
    expect(open().map).not.toBeNull()
    hold(60)
    expect(open().map).toBeNull()
  })

  it('comes back when the loop’s marks are gone, with what is next', async () => {
    const { open, tap, rest, slips, state, saved } = await slipped()
    const loop = [...BAR[1]!, ...BAR[2]!]
    tap(30)
    for (let i = 0; i < 3; i++) {
      expect(open().map).toBeNull()
      tap(...loop)
      rest()
    }
    expect(slips()).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 })
    expect(open().map).toEqual({ next: null })
    tap(30)
    expect(open().session?.bars).toEqual({ from: 0, to: 3 })
    // A suggestion is never what the player picked.
    expect(open().choices.bars).toBeNull()
    expect(saved.state.pieces[0]?.choices).toBeUndefined()
    // Nothing played since, so End has nothing to show.
    expect(state().end()).toBe(false)
  })

  it('waits for all of the loop’s marks after changing hands in its last bar', async () => {
    const { open, state, tap, rest } = await slipped()
    tap(30)
    for (let i = 0; i < 2; i++) {
      tap(...BAR[1]!, ...BAR[2]!)
      rest()
    }
    // Bar 3 comes clean, but bar 2 not yet.
    tap(...BAR[1]!.slice(0, 1), WRONG, 65, 47)
    state().pickHands('right')
    tap(67, 69)
    rest()
    expect(open().map).toBeNull()
    expect(open().session?.bars).toEqual({ from: 1, to: 2 })
  })

  it('isn’t kept away by a player who goes straight on', async () => {
    const { open, tap, rest } = await slipped()
    const loop = [...BAR[1]!, ...BAR[2]!]
    tap(30, ...loop, ...loop, ...loop, 64)
    rest()
    expect(open().map).toEqual({ next: null })
  })

  it('comes on End, and goes back to the player’s own loop', async () => {
    const { state, tap, open } = await setup()
    state().pickBars({ from: 3, to: 3 })
    tap(WRONG, WRONG)
    expect(state().end()).toBe(true)
    expect(open().map).toEqual({ next: { from: 3, to: 3 } })
    state().playAgain()
    expect(open().session?.bars).toEqual({ from: 3, to: 3 })
    tap(...BAR[3]!)
    state().end()
    state().playNext()
    expect(open().suggested).toEqual({ bars: { from: 3, to: 3 } })
    state().pickBars({ from: 0, to: 0 })
    expect(open().suggested).toBeNull()
    expect(open().session?.bars).toEqual({ from: 0, to: 0 })
  })

  it('suggests only bars the hand in play has notes in', async () => {
    const { state, tap, open } = await setup()
    const noRight = {
      ...PIECE,
      notes: PIECE.notes.filter((n) => n.bar !== 0 || n.staff === 1),
    }
    state().drawn(noRight)
    tap(WRONG, 43)
    state().pickHands('right')
    tap(64)
    state().end()
    expect(open().map).toEqual({ next: null })
  })
})

describe('opened by the routine (§6.13)', () => {
  const reopened = async (...keys: (number | number[])[]) => {
    const piece = await setup()
    const { state, id, tap, rest, open } = piece
    tap(...keys)
    rest()
    state().close()
    await state().openPiece(id, { worstFirst: true })
    state().drawn(PIECE)
    return { ...piece, session: () => open().session }
  }

  it('loops the marked bars, and waits at the first', async () => {
    const [a, b, c, d] = BAR
    const { session, open, saved } = await reopened(
      ...a!,
      ...b!,
      WRONG,
      ...c!,
      ...d!,
    )
    const slipped = saved.state.pieces[0]?.marks?.filter((m) => m.slips > 0)
    expect(slipped).toHaveLength(1)
    const bar = slipped![0]!.bar
    expect(session()?.bars).toMatchObject({ from: bar })
    expect(session()?.follow.done).toBe(false)
    expect(open().map).toBeNull()
    // It is no pick of the player's.
    expect(open().choices.bars).toBeNull()
  })

  it('is the whole piece with none marked', async () => {
    const { session } = await reopened(...WHOLE)
    expect(session()?.bars).toEqual({ from: 0, to: 3 })
  })
})
