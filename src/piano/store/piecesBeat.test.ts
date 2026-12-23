// A piece in time (PIANO.md §6.9), through the store and its clock.

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { fakeBrowser, fakeFiles } from '../../shared/testing'
import {
  FASTEST_SPEED,
  SLOWEST_SPEED,
  SPEED_STEP,
  type Click,
  type WrittenBar,
  type WrittenNote,
  type WrittenPiece,
} from '../practice/pieces'
import { written } from '../practice/pieces/testing'
import {
  CLOCK_GAP_MS,
  LEAST_REACH_MS,
  ON_BEAT_MS,
} from '../practice/tolerances'
import { PiecesStorage } from '../storage'
import { createPiecesStore, LOOP_PAUSE_MS } from './piecesStore'

const XML = new TextEncoder().encode('<score-partwise/>')
const PIANO = { name: 'Piano', staves: 2 }

// A clock whose sound comes out late, as over Bluetooth: what is set for a
// moment is heard at that moment of `now`, but can't be set closer than the lag.
const LAG_MS = 180

async function setup(piece: WrittenPiece) {
  const saved = new PiecesStorage(fakeBrowser().open())
  let now = 50_000
  let asleep = false
  const clicks: { kind: Click; at: number; setAt: number }[] = []
  const notes: { midi: number; at: number; setAt: number }[] = []
  const cancel = vi.fn()
  const connected = { is: true }
  const store = createPiecesStore({
    saved,
    files: fakeFiles(),
    play: () => {},
    silence: () => {},
    whenAudible: (start) => start(),
    hasKeyboard: () => connected.is,
    now: () => now,
    beat: {
      clock: () => ({
        now: () => now,
        soonest: () => now + LAG_MS,
        runs: () => !asleep,
        sounds: true,
      }),
      click: (kind, at) => clicks.push({ kind, at, setAt: now }),
      play: ({ midi }, at) => notes.push({ midi, at, setAt: now }),
      cancel,
    },
  })
  const state = () => store.getState()
  const id = await state().add('Tune', XML, piece)
  if (id === null) throw new Error('not added')
  await state().openPiece(id)
  state().drawn(piece)
  const hold = (...keys: number[]) => state().onHeldChange(new Set(keys))
  // Frames, a little uneven.
  let frame = 0
  const until = (at: number) => {
    while (now < at) {
      now = Math.min(at, now + [16, 17, 33][frame++ % 3]!)
      state().tick()
    }
  }
  const press = (at: number, ...keys: number[]) => {
    until(at)
    hold(...keys)
    now += 1
    hold()
  }
  const open = () => {
    const { open } = state()
    if (open === null) throw new Error('nothing open')
    return open
  }
  const slips = () =>
    Object.fromEntries(
      (saved.state.pieces[0]?.marks ?? []).map((m) => [m.bar, m.slips]),
    )
  return {
    ...{ state, saved, id, open, hold, until, press, slips },
    ...{ clicks, notes, cancel, connected },
    clock: () => open().session?.clock,
    time: () => now,
    sleep: (ms: number) => (now += ms),
    stopSound: () => (asleep = true),
    // Starts the count with a key, and says when the first bar will come: a
    // count-in is one bar, which the test knows the length of.
    start: (countMs: number) => {
      hold(100)
      hold()
      const first = clicks.at(-1)
      if (first === undefined) throw new Error('no click')
      return clicks.find(({ setAt }) => setAt === first.setAt)!.at + countMs
    },
  }
}

const meter = (beats: number, unit: number, groups?: number[]) => ({
  meter: { beats, unit, ...(groups && { groups }) },
  length: beats / unit,
})
const four = (at: number, tempo = 60): WrittenBar => ({
  ...{ at, tempo, fifths: 0 },
  ...meter(4, 4),
})

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a player with perfect time', () => {
  // Written as lengths in quarters, with each stretch's own tempo, so that when
  // everything comes is worked out here a second way.
  type Moment = [quarters: number, keys: number[], more?: Partial<WrittenNote>]
  const PLAN: {
    tempo: number
    meter: ReturnType<typeof meter>
    length?: number
    moments: Moment[]
    // A tempo from the moment with this index on.
    then?: [moment: number, tempo: number]
  }[] = [
    // A pickup.
    { tempo: 96, meter: meter(4, 4), length: 1 / 4, moments: [[1, [67]]] },
    // Chords, sixteenths and a repeated note, slowing down inside the bar.
    {
      tempo: 96,
      meter: meter(4, 4),
      moments: [
        [1, [48, 60, 64]],
        [0.25, [65]],
        [0.25, [65]],
        [0.25, [65]],
        [0.25, [67]],
        [1, [55, 72]],
        [1, [71]],
      ],
      then: [5, 70],
    },
    // Triplets, which don't add up evenly.
    {
      tempo: 132,
      meter: meter(3, 4),
      moments: [
        [1 / 3, [60]],
        [1 / 3, [62]],
        [1 / 3, [64]],
        [1 / 3, [60]],
        [1 / 3, [62]],
        [1 / 3, [64]],
        [1, [48, 67]],
      ],
    },
    // Dotted quarters, with a trill and a chord no hand can hold.
    {
      tempo: 108,
      meter: meter(6, 8),
      moments: [
        [1.5, [67], { ornament: 'trill', length: 0.375 }],
        [0.5, [43, 60], { staff: 1 }],
        [0.5, [60]],
        [0.5, [62]],
      ],
    },
    {
      tempo: 128,
      meter: meter(8, 8, [3, 3, 2]),
      moments: [
        [1.5, [48, 67]],
        [1.5, [50, 69]],
        [0.125, [71]],
        [0.125, [71]],
        [0.125, [72]],
        [0.125, [74]],
        [0.5, [76]],
      ],
    },
    // Thirty-seconds at 200.
    {
      tempo: 200,
      meter: meter(5, 8),
      moments: [
        ...Array.from({ length: 12 }, (_, i): Moment => [0.125, [60 + i]]),
        [1, [72]],
      ],
    },
  ]
  const bars: WrittenBar[] = []
  const notes: WrittenNote[] = []
  const moments: { ms: number; keys: number[] }[] = []
  let at = 0
  let ms = 0
  PLAN.forEach((plan, bar) => {
    const { then } = plan
    const start = at
    let tempo = plan.tempo
    let changes: WrittenBar['tempos']
    plan.moments.forEach(([quarters, keys, more], i) => {
      if (then?.[0] === i) {
        tempo = then[1]
        changes = [{ at, tempo }]
      }
      moments.push({ ms, keys })
      for (const midi of keys) {
        const length = quarters / 4
        notes.push(written({ at, midi, bar, length, ...more }))
      }
      at += quarters / 4
      ms += (quarters * 60_000) / tempo
    })
    bars.push({
      at: start,
      tempo: plan.tempo,
      fifths: 0,
      ...plan.meter,
      ...(plan.length && { length: plan.length }),
      ...(changes && { tempos: changes }),
    })
  })
  const piece = { notes, bars, parts: [PIANO] }
  const endMs = ms
  // The pickup's bar is filled up: three beats at 96.
  const COUNT_MS = (3 * 60_000) / 96
  const CLEAN = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  const speeds: number[] = []
  for (let s = SLOWEST_SPEED; s <= FASTEST_SPEED; s += SPEED_STEP) {
    speeds.push(s)
  }

  it.each(speeds)('is never marked at %i%%', async (speed) => {
    const run = await setup(piece)
    run.state().pickPace('time')
    run.state().pickSpeed(speed)
    const scale = 100 / speed
    const zero = run.start(COUNT_MS * scale)
    for (const { ms, keys } of moments) run.press(zero + ms * scale, ...keys)
    const session = run.open().session
    expect(session?.follow.slips).toBe(0)
    run.until(zero + endMs * scale + 500)
    expect(run.slips()).toEqual(CLEAN)
    // Every click was on the way before its time.
    for (const { at, setAt } of [...run.clicks, ...run.notes]) {
      expect(at).toBeGreaterThanOrEqual(setAt + LAG_MS)
    }
    // And lands on the notes: the first beat of every full bar, and all three of
    // the uneven one.
    const strong = run.clicks.filter(({ kind }) => kind === 'bar')
    expect(strong.map(({ at }) => (at - zero) / scale)).toEqual(
      [-COUNT_MS, ...[1, 8, 15, 19, 26].map((i) => moments[i]?.ms ?? 0)].map(
        (ms) => expect.closeTo(ms, 1) as number,
      ),
    )
  })

  it.each([20, 60, 100, 120])(
    'nor one who wobbles inside the tolerance at %i%%',
    async (speed) => {
      const run = await setup(piece)
      run.state().pickPace('time')
      run.state().pickSpeed(speed)
      const scale = 100 / speed
      const zero = run.start(COUNT_MS * scale)
      const times = moments.map(({ ms }) => ms * scale)
      times.forEach((time, i) => {
        const gap = Math.min(
          time - (times[i - 1] ?? -Infinity),
          (times[i + 1] ?? Infinity) - time,
        )
        // Neighbours closer than this share their room.
        const room = Math.min(ON_BEAT_MS, gap / 2)
        const off = gap / 2 < LEAST_REACH_MS ? 0 : room - 3
        run.press(zero + time + (i % 2 ? off : -off), ...moments[i]!.keys)
      })
      run.until(zero + endMs * scale + 500)
      expect(run.slips()).toEqual(CLEAN)
    },
  )
})

// Four bars of four quarters at 60, a note to each; the left hand has the first
// of every bar and one in the middle of the last beat.
const KEYS = [60, 62, 64, 65, 67, 69, 71, 72, 74, 72, 71, 69, 67, 65, 64, 62]
const TUNE: WrittenPiece = {
  notes: [
    ...KEYS.map((midi, i) => written({ at: i / 4, midi })),
    ...[0, 1, 2, 3].flatMap((bar) => [
      written({ at: bar, midi: 43 + bar, staff: 1 }),
      written({ at: bar + 7 / 8, midi: 50, staff: 1 }),
    ]),
  ],
  bars: [0, 1, 2, 3].map((at) => four(at)),
  parts: [PIANO],
}

// The right hand alone, at 100%, with a player.
async function right(from?: number, to = from) {
  const run = await setup(TUNE)
  run.state().pickHands('right')
  run.state().pickPace('time')
  run.state().pickSpeed(100)
  if (from !== undefined) run.state().pickBars({ from, to: to ?? from })
  const first = from ?? 0
  return {
    ...run,
    // Bars played right, but for the notes left out.
    play: (zero: number, count = 1, without: number[] = []) => {
      for (let i = 0; i < count * 4; i++) {
        const key = KEYS[first * 4 + i]
        if (key !== undefined && !without.includes(i)) {
          run.press(zero + i * 1000, key)
        }
      }
    },
  }
}

describe('a pass in time', () => {
  it('waits for a key, counts one bar in, and then doesn’t wait', async () => {
    const { clock, start, until, clicks, open, slips } = await right()
    expect(clock()).toEqual({ phase: 'ready', count: 0 })
    until(60_000)
    expect(clicks).toEqual([])
    const zero = start(4000)
    const counts = [0, 1, 2, 3].map((i) => {
      until(zero - 4000 + i * 1000 + 20)
      return clock()?.count
    })
    expect(counts).toEqual([1, 2, 3, 4])
    expect(clock()?.phase).toBe('counting')
    until(zero + 20)
    expect(clock()?.phase).toBe('playing')
    expect(open().session?.follow.position).toBe(0)
    until(zero + 2020)
    expect(open().session?.follow.position).toBe(2)
    // Nothing has been played yet, so nothing is marked.
    expect(slips()).toEqual({})
    expect(clicks.slice(0, 5).map(({ kind }) => kind)).toEqual([
      ...['bar', 'beat', 'beat', 'beat'],
      'bar',
    ])
  })

  it('plays the hand left out on the beat, whatever the player does', async () => {
    const { start, until, notes } = await right()
    const zero = start(4000)
    until(zero + 6000)
    expect(notes.map(({ midi, at }) => [midi, at - zero])).toEqual([
      [43, 0],
      [50, 3500],
      [44, 4000],
    ])
  })

  it('marks the bar of a missed note once the player plays on', async () => {
    const { start, play, until, slips, open, hold } = await right()
    const zero = start(4000)
    play(zero, 1, [3])
    until(zero + 3900)
    expect(open().session?.follow).toMatchObject({ missed: new Set([3]) })
    expect(slips()).toEqual({})
    until(zero + 4000)
    hold(67)
    expect(slips()).toEqual({ 0: 1 })
  })

  it('goes to the map after the last bar', async () => {
    const { start, play, until, slips, open } = await right()
    const zero = start(4000)
    play(zero, 4, [6, 7])
    until(zero + 16_100)
    expect(open().map).toBeNull()
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(open().map).toEqual({ next: { from: 1, to: 1 } })
    expect(slips()).toEqual({ 0: 0, 1: 2, 2: 0, 3: 0 })
  })

  it('counts in from the map’s key, and loops on the beat', async () => {
    const { start, play, until, open, hold, clock, clicks, slips, time } =
      await right()
    play(start(4000), 4, [6, 7])
    until(time() + 1500)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    clicks.length = 0
    hold(48)
    expect(clock()).toEqual({ phase: 'counting', count: 1 })
    hold()
    expect(open().session?.bars).toEqual({ from: 1, to: 1 })
    const zero = clicks[0]!.at + 4000
    const bar = [67, 69, 71, 72]
    const once = (from: number) => {
      // Playing over the count-in is no mistake.
      press(from - 2500, 30)
      bar.forEach((key, i) => press(from + i * 1000, key))
    }
    const press = (at: number, key: number) => {
      until(at)
      hold(key)
      hold()
    }
    bar.forEach((key, i) => press(zero + i * 1000, key))
    // The bar over, its count-in goes on without a gap.
    once(zero + 8000)
    expect(slips()[1]).toBe(2)
    until(zero + 12_100)
    expect(clicks.map(({ at }) => (at - zero) / 1000)).toEqual(
      Array.from({ length: clicks.length }, (_, i) => i - 4),
    )
    // The third clean one is the last, and counts nothing in after it.
    const before = clicks.length
    bar.forEach((key, i) => press(zero + 16_000 + i * 1000, key))
    until(zero + 20_100)
    expect(clicks.slice(before).at(-1)!.at).toBe(zero + 19_000)
    expect(slips()[1]).toBe(0)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(open().map).toEqual({ next: null })
  })

  it('keeps the beat when the loop’s last pass goes wrong at the end', async () => {
    const { start, play, until, open, hold, clicks, clock, slips, time } =
      await right()
    play(start(4000), 4, [6, 7])
    until(time() + 1500)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    clicks.length = 0
    hold(48)
    hold()
    const zero = clicks[0]!.at + 4000
    const pass = (from: number, without: number[] = []) =>
      [67, 69, 71, 72].forEach((key, i) => {
        until(from + i * 1000)
        if (!without.includes(i)) hold(key)
        hold()
      })
    pass(zero)
    pass(zero + 8000)
    pass(zero + 16_000, [3])
    until(zero + 21_000)
    expect(slips()[1]).toBe(3)
    expect(clock()).toEqual({ phase: 'counting', count: 2 })
    // The first click had to be there before the last note could be judged.
    expect(
      clicks.map(({ at }) => at - zero).filter((at) => at > 19_000),
    ).toEqual([21_000])
    until(zero + 24_000)
    expect(clock()?.phase).toBe('playing')
    expect(open().map).toBeNull()
  })

  it('stops a loop nobody plays, and marks nothing', async () => {
    const { start, until, clock, slips, clicks } = await right(1)
    const zero = start(4000)
    until(zero + 4100)
    expect(clock()).toEqual({ phase: 'ready', count: 0 })
    const { length } = clicks
    until(zero + 9000)
    expect(clicks).toHaveLength(length)
    expect(slips()).toEqual({})
  })

  it('goes on with a loop the player picked', async () => {
    const { start, play, until, clock, slips } = await right(1)
    const zero = start(4000)
    for (let i = 0; i < 5; i++) play(zero + i * 8000)
    until(zero + 36_100)
    expect(clock()).toMatchObject({ phase: 'counting' })
    expect(slips()).toEqual({ 1: 0 })
  })
})

describe('changes and stops', () => {
  it('stands ready again in the same bar when something is picked', async () => {
    const { start, play, state, clock, open, cancel, until, time, clicks } =
      await right()
    play(start(4000), 1)
    until(time() + 1300)
    cancel.mockClear()
    state().pickSpeed(80)
    expect(cancel).toHaveBeenCalled()
    expect(clock()).toEqual({ phase: 'ready', count: 0 })
    expect(open().session?.spots[0]?.bar).toBe(1)
    const { length } = clicks
    until(time() + 3000)
    expect(clicks).toHaveLength(length)
    state().pickPace('waits')
    expect(clock()).toBeNull()
    expect(open().session?.spots[0]?.bar).toBe(1)
  })

  it('keeps the start the hand rests in, when nothing was played yet', async () => {
    const { state, start, until, notes, clock } = await setup({
      ...TUNE,
      notes: TUNE.notes.filter(({ bar, staff }) => bar > 1 || staff === 1),
    })
    state().pickHands('right')
    state().pickPace('time')
    state().pickSpeed(100)
    const zero = start(4000)
    until(zero + 100)
    expect(notes.map(({ midi, at }) => [midi, at - zero])).toEqual([[43, 0]])
    // Nor when it stops there.
    until(zero + 5000)
    state().pickSpeed(50)
    expect(clock()?.phase).toBe('ready')
    notes.length = 0
    until(start(8000) + 100)
    expect(notes.map(({ midi }) => midi)).toEqual([43])
  })

  it('remembers pace and speed, and starts at 60%', async () => {
    const { state, id, open, clock } = await setup(TUNE)
    expect(open().choices).toMatchObject({ pace: 'waits', speed: 60 })
    state().pickPace('time')
    state().pickSpeed(75)
    state().close()
    await state().openPiece(id)
    state().drawn(TUNE)
    expect(open().choices).toMatchObject({ pace: 'time', speed: 75 })
    expect(clock()?.phase).toBe('ready')
  })

  it.each([
    ['the computer sleeps', 'sleep'],
    ['the sound stops', 'sound'],
    ['the keyboard is unplugged', 'keyboard'],
  ])('stands still when %s, with nothing missed', async (_, what) => {
    const run = await right()
    const zero = run.start(4000)
    run.play(zero, 1)
    run.until(zero + 4300)
    if (what === 'sleep') run.sleep(CLOCK_GAP_MS + 100)
    if (what === 'sound') run.stopSound()
    if (what === 'keyboard') run.connected.is = false
    run.until(run.time() + 50)
    expect(run.clock()).toEqual({ phase: 'ready', count: 0 })
    expect(run.open().session?.spots[0]?.bar).toBe(1)
    expect(run.slips()).toEqual({ 0: 0 })
  })

  // The audio clock may stop with it, and then knows nothing of the time away.
  it('stands still after a sleep the sound clock has slept through', async () => {
    const { start, play, until, time, clock, slips } = await right()
    play(start(4000), 1)
    vi.advanceTimersByTime(CLOCK_GAP_MS + 5000)
    until(time() + 20)
    expect(clock()?.phase).toBe('ready')
    expect(slips()).toEqual({ 0: 0 })
  })

  it('takes a key pressed right after a sleep as the next start', async () => {
    const { start, play, sleep, hold, clock, slips } = await right()
    play(start(4000), 1)
    sleep(CLOCK_GAP_MS + 5000)
    hold(61)
    expect(clock()?.phase).toBe('ready')
    expect(slips()).toEqual({ 0: 0 })
  })

  it('stands still for Listen', async () => {
    const { start, play, state, clock, until, time } = await right()
    play(start(4000), 1)
    until(time() + 1300)
    state().listen()
    expect(state().listening).toBe(true)
    expect(clock()?.phase).toBe('ready')
  })

  it('ends in the map, without what the player had no time for', async () => {
    const { start, play, state, slips, until, time, open } = await right()
    play(start(4000), 1)
    until(time() + 3300)
    expect(state().end()).toBe(true)
    expect(open().map).toEqual({ next: null })
    expect(slips()).toEqual({ 0: 0 })
  })
})
