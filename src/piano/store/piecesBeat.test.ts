// A piece in time (PIANO.md §6.9), through the store and its clock.

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { fakeBrowser, fakeFiles } from '../../shared/testing'
import {
  FASTEST_SPEED,
  SLOWEST_SPEED,
  SPEED_STEP,
  type BarRange,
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
import { isBeat } from '../practice/beat'
import { createPiecesStore, LOOP_PAUSE_MS, speedOf } from './piecesStore'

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
  const barStarts: number[] = []
  let at = 0
  let ms = 0
  PLAN.forEach((plan, bar) => {
    const { then } = plan
    const start = at
    barStarts.push(ms)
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
  // The same with bars 1 to 3 repeated, the last of them as a first ending, and
  // then all of it from the pickup, as after a D.C.
  const ORDER = [0, 1, 2, 3, 1, 2, 4, 0, 1, 2, 4, 5]
  const starts = [...barStarts, endMs]
  let repeatedMs = 0
  const repeated = ORDER.flatMap((bar) => {
    const [from = 0, to = 0] = [starts[bar], starts[bar + 1]]
    const begins = repeatedMs
    repeatedMs += to - from
    return moments
      .filter(({ ms }) => ms > from - 1 && ms < to - 1)
      .map(({ ms, keys }) => ({ ms: begins + ms - from, keys }))
  })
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

  it.each([20, 60, 85, 100, 120])(
    'nor through repeats and endings at %i%%',
    async (speed) => {
      const run = await setup({ ...piece, order: ORDER })
      run.state().pickPace('time')
      run.state().pickSpeed(speed)
      run.state().pickRepeats(true)
      const scale = 100 / speed
      const zero = run.start(COUNT_MS * scale)
      for (const { ms, keys } of repeated) {
        run.press(zero + ms * scale, ...keys)
      }
      expect(run.open().session?.follow.slips).toBe(0)
      run.until(zero + repeatedMs * scale + 500)
      expect(run.slips()).toEqual(CLEAN)
      // A pickup is a fourth beat, however often it comes.
      const strong = run.clicks.filter(({ kind }) => kind === 'bar')
      expect(strong).toHaveLength(1 + ORDER.filter((bar) => bar > 0).length)
    },
  )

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
    // When the first bar comes that is being counted in now.
    backIn: () =>
      (run.clicks.findLast(({ kind }) => kind === 'bar')?.at ?? NaN) + 4000,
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

describe('Speed climbs', () => {
  const climbing = async (bars: [from: number, to?: number]) => {
    const run = await right(...bars)
    run.state().pickSpeed(90)
    run.state().pickOption('climbs', true)
    const speed = () => speedOf(run.open())
    // The first bar of the pass after the one from `zero`: on the beat, a bar later
    // at the speed of that one, whether it is the same or not.
    const next = (zero: number) => {
      const end = zero + 4000 / (speed() / 100)
      run.until(run.time() + 300)
      return end + 4000 / (speed() / 100)
    }
    const bar = (zero: number, without: number[] = []) => {
      const quarter = 1000 / (speed() / 100)
      const first = bars[0] * 4
      for (let i = 0; i < 4; i++) {
        const key = KEYS[first + i]!
        if (!without.includes(i)) run.press(zero + i * quarter, key)
      }
      run.until(zero + 4 * quarter - 60)
    }
    return { ...run, speed, next, bar }
  }

  it('goes 5% faster after three clean passes, up to 100%', async () => {
    const { start, bar, next, speed, open, until, clicks } = await climbing([1])
    let zero = start(4000 / 0.9)
    const speeds: number[] = []
    for (let i = 0; i < 9; i++) {
      bar(zero)
      zero = next(zero)
      speeds.push(speed())
      // Its clicks are there too, all or all but the first.
      const beat = 1000 / (speed() / 100)
      until(zero - beat)
      const heard = clicks.filter(
        ({ at }) => at > zero - 3.5 * beat && at < zero,
      )
      expect(heard.map(({ at }) => (at - zero) / beat)).toEqual(
        [-3, -2, -1].map((n) => expect.closeTo(n, 3) as number),
      )
      expect(open().session?.because).toBe(
        i === 2 || i === 5 ? 'climbed' : null,
      )
    }
    expect(speeds).toEqual([90, 90, 95, 95, 95, 100, 100, 100, 100])
    expect(open().session?.clock?.phase).toBe('counting')
  })

  it('starts counting again after a slip', async () => {
    const { start, bar, next, speed, open } = await climbing([1])
    let zero = start(4000 / 0.9)
    const speeds: number[] = []
    const runs: (number | null | undefined)[] = []
    for (const without of [[], [], [3], [], [], []]) {
      bar(zero, without)
      zero = next(zero)
      speeds.push(speed())
      runs.push(open().session?.runs)
    }
    expect(speeds).toEqual([90, 90, 90, 90, 90, 95])
    // Which is what the count-in says.
    expect(runs).toEqual([1, 2, 0, 1, 2, 0])
  })

  it('leaves the speed that was picked alone', async () => {
    const run = await climbing([1])
    let zero = run.start(4000 / 0.9)
    for (let i = 0; i < 3; i++) {
      run.bar(zero)
      zero = run.next(zero)
    }
    expect(run.speed()).toBe(95)
    expect(run.saved.state.pieces[0]?.choices?.speed).toBe(90)
    // The next one is played from what it climbed to.
    run.state().restart()
    expect(run.speed()).toBe(95)
    run.state().pickBars(null)
    expect(run.speed()).toBe(90)
  })

  it('goes on from there when the player changes it', async () => {
    const run = await climbing([1])
    let zero = run.start(4000 / 0.9)
    for (let i = 0; i < 3; i++) {
      run.bar(zero)
      zero = run.next(zero)
    }
    run.state().pickSpeed(run.speed() - 5)
    expect(run.speed()).toBe(90)
  })

  it('does nothing in the whole piece, or without being asked to', async () => {
    const { start, play, until, open } = await right(1)
    const zero = start(4000)
    for (let i = 0; i < 4; i++) play(zero + i * 8000)
    until(zero + 28_100)
    expect(speedOf(open())).toBe(100)
    const whole = await right()
    whole.state().pickOption('climbs', true)
    whole.play(whole.start(4000), 4)
    whole.until(whole.time() + 1100)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(whole.open().map).not.toBeNull()
    expect(whole.open().climbed).toBeNull()
  })

  it('takes a suggested loop to full speed before the map comes back', async () => {
    const run = await climbing([1])
    run.state().pickBars(null)
    run.state().pickSpeed(95)
    // One slip, in bar 1.
    const quarter = 1000 / 0.95
    const whole = run.start(4 * quarter)
    KEYS.forEach((key, i) => i !== 5 && run.press(whole + i * quarter, key))
    run.until(run.time() + 1300)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(run.open().map).toEqual({ next: { from: 1, to: 1 } })
    run.clicks.length = 0
    let zero = run.start(4 * quarter)
    const speeds: number[] = []
    for (let i = 0; i < 6; i++) {
      run.bar(zero)
      if (i < 5) zero = run.next(zero)
      speeds.push(run.speed())
    }
    // Its mark is gone after three, and it goes on.
    expect(speeds).toEqual([95, 95, 100, 100, 100, 100])
    run.until(run.time() + 400)
    const { length } = run.clicks
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(run.open().map).toEqual({ next: null })
    expect(run.clicks).toHaveLength(length)
  })
})

describe('Loop without count-in', () => {
  const straight = async (...bars: [from: number, to?: number]) => {
    const run = await right(...bars)
    run.state().pickOption('straightOn', true)
    return run
  }
  const phase = (run: Awaited<ReturnType<typeof straight>>) =>
    run.clock()?.phase

  it('counts in once, and goes around on the beat with all its sound', async () => {
    const run = await straight(1)
    const zero = run.start(4000)
    run.clicks.length = 0
    for (let i = 0; i < 4; i++) {
      run.play(zero + i * 4000)
      run.until(zero + (i + 1) * 4000 - 20)
      expect(phase(run)).toBe('playing')
    }
    run.until(zero + 16_500)
    expect(run.slips()).toEqual({ 1: 0 })
    const { clicks, notes } = run
    const beats = clicks.filter(({ at }) => at >= zero && at < zero + 16_000)
    expect(beats.map(({ at }) => at - zero)).toEqual(
      Array.from({ length: 16 }, (_, i) => i * 1000),
    )
    expect(beats.map(({ kind }) => kind === 'bar')).toEqual(
      Array.from({ length: 16 }, (_, i) => i % 4 === 0),
    )
    // And the hand left out, on its first beat too.
    expect(
      notes.map(({ at }) => at - zero).filter((at) => at < 16_000),
    ).toEqual([0, 1, 2, 3].flatMap((i) => [i * 4000, i * 4000 + 3500]))
    for (const { at, setAt } of [...beats, ...notes]) {
      expect(at).toBeGreaterThanOrEqual(setAt + LAG_MS)
    }
  })

  it('takes a first note a little early, and a last one a little late', async () => {
    const run = await straight(1)
    const zero = run.start(4000)
    run.play(zero)
    for (let i = 1; i < 4; i++) {
      const from = zero + i * 4000
      run.press(from - ON_BEAT_MS + 5, KEYS[4]!)
      run.press(from + 1000, KEYS[5]!)
      run.press(from + 2000, KEYS[6]!)
      run.press(from + 3000 + ON_BEAT_MS - 5, KEYS[7]!)
    }
    run.until(zero + 16_100)
    expect(run.slips()).toEqual({ 1: 0 })
    // Which is not out of the loop's beat.
    expect(phase(run)).toBe('playing')
  })

  it('takes a key that comes before the frame that would begin its pass', async () => {
    const run = await straight(1)
    const zero = run.start(4000)
    run.play(zero)
    // No frame for a while, over the end of the bar.
    run.until(zero + 3600)
    run.sleep(zero + 4050 - run.time())
    run.hold(KEYS[4]!)
    run.hold()
    expect(run.slips()).toEqual({ 1: 0 })
    const { follow } = run.open().session!
    expect(isBeat(follow) && [...follow.hit]).toEqual([0])
  })

  it('marks what goes wrong, and goes on', async () => {
    const run = await straight(1, 2)
    const zero = run.start(4000)
    run.play(zero, 2, [7])
    run.play(zero + 8000, 2, [0])
    run.until(zero + 16_100)
    expect(run.slips()).toEqual({ 1: 1, 2: 1 })
    expect(phase(run)).toBe('playing')
  })

  it('stops when nobody plays', async () => {
    const run = await straight(1)
    const zero = run.start(4000)
    run.play(zero)
    run.until(zero + 8100)
    expect(run.clock()).toEqual({ phase: 'ready', count: 0 })
    const { length } = run.clicks
    run.until(zero + 20_000)
    expect(run.clicks).toHaveLength(length)
    expect(run.slips()).toEqual({ 1: 0 })
  })

  it('takes effect at once, on and off', async () => {
    const run = await right(1)
    const zero = run.start(4000)
    run.play(zero, 1, [3])
    run.state().pickOption('straightOn', true)
    expect(phase(run)).toBe('playing')
    run.press(zero + 3000, KEYS[7]!)
    // Early, in what was the bar before when that one began.
    run.press(zero + 3900, KEYS[4]!)
    run.press(zero + 5000, KEYS[5]!)
    run.press(zero + 6000, KEYS[6]!)
    run.press(zero + 7000, KEYS[7]!)
    expect(run.slips()).toEqual({ 1: 0 })
    run.state().pickOption('straightOn', false)
    run.until(zero + 8100)
    expect(run.clock()).toEqual({ phase: 'counting', count: 1 })
    expect(run.slips()).toEqual({ 1: 0 })
  })

  it('still counts in a loop that gets faster, at its new speed', async () => {
    const run = await straight(1)
    run.state().pickSpeed(95)
    run.state().pickOption('climbs', true)
    const quarter = 1000 / 0.95
    const zero = run.start(4 * quarter)
    const pass = (from: number, beat: number) => {
      for (let i = 0; i < 4; i++) run.press(from + i * beat, KEYS[4 + i]!)
    }
    for (let i = 0; i < 3; i++) {
      expect(phase(run)).toBe(i === 0 ? 'counting' : 'playing')
      pass(zero + i * 4 * quarter, quarter)
    }
    const end = zero + 12 * quarter
    run.until(end + 50)
    expect(phase(run)).toBe('counting')
    expect(run.open().session?.because).toBe('climbed')
    expect(speedOf(run.open())).toBe(100)
    pass(end + 4000, 1000)
    // The whole count is heard: the last note was judged in time for it.
    const count = run.clicks.filter(({ at }) => at > end - 1 && at < end + 3999)
    expect(count.map(({ at }) => Math.round(at - end))).toEqual([
      0, 1000, 2000, 3000,
    ])
    run.until(end + 8100)
    expect(phase(run)).toBe('playing')
    expect(run.slips()).toEqual({ 1: 0 })
  })

  it('counts back in for who stalls right after going around', async () => {
    const run = await straight(1, 2)
    run.state().pickOption('stallWaits', true)
    const zero = run.start(4000)
    run.play(zero, 2)
    run.until(zero + 12_050)
    expect(run.clock()).toEqual({ phase: 'counting', count: 1 })
    expect(run.open().session?.because).toBe('stalled')
    expect(run.open().session?.spots[0]?.bar).toBe(1)
    // Once: then it stands still.
    run.until(zero + 20_600)
    expect(run.clock()).toEqual({ phase: 'ready', count: 0 })
    expect(run.slips()).toEqual({ 1: 0, 2: 0 })
  })

  it('goes back to the map when a suggested loop is clean', async () => {
    const run = await right()
    run.state().pickOption('straightOn', true)
    run.play(run.start(4000), 4, [6])
    run.until(run.time() + 1300)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(run.open().map).toEqual({ next: { from: 1, to: 1 } })
    run.clicks.length = 0
    const zero = run.start(4000)
    const bar = (from: number) =>
      KEYS.slice(4, 8).forEach((key, i) => run.press(from + i * 1000, key))
    for (let i = 0; i < 3; i++) bar(zero + i * 4000)
    run.until(zero + 12_100)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(run.open().map).toEqual({ next: null })
    // With nothing begun after it.
    expect(run.clicks.at(-1)?.at).toBe(zero + 11_000)
  })

  it('does nothing in the whole piece', async () => {
    const run = await right()
    run.state().pickOption('straightOn', true)
    const zero = run.start(4000)
    run.play(zero, 4)
    run.until(zero + 16_100)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(run.open().map).toEqual({ next: null })
  })
})

describe('a loop from a pickup', () => {
  // From the last beat of the first bar on: through the third beat of the next,
  // or to its end.
  const UNTIL_PICKUP = { from: 0, start: 0.75, to: 1, end: 0.75 }
  const TO_THE_END = { from: 0, start: 0.75, to: 1 }
  const pickup = async (loop: typeof TO_THE_END, straightOn: boolean) => {
    const run = await right()
    run.state().pickBars(loop)
    run.state().pickOption('straightOn', straightOn)
    return {
      ...run,
      pass: (zero: number, notes: number) =>
        KEYS.slice(3, 3 + notes).forEach((key, i) =>
          run.press(zero + i * 1000, key),
        ),
    }
  }

  it.each([
    ['without a count-in, straight on', UNTIL_PICKUP, true, 4, 4000],
    ['without one, by the beats that are missing', TO_THE_END, true, 5, 8000],
    ['with one', TO_THE_END, false, 5, 8000],
    ['with one, after the rest of its bar', UNTIL_PICKUP, false, 4, 8000],
  ])('goes around %s', async (_, loop, straightOn, notes, takes) => {
    const run = await pickup(loop, straightOn)
    // Three beats, and the player comes in on the fourth.
    const zero = run.start(3000)
    run.until(zero - 500)
    expect(run.clock()).toEqual({ phase: 'counting', count: 3 })
    for (let i = 0; i < 4; i++) run.pass(zero + i * takes, notes)
    const over = zero + 3 * takes + notes * 1000
    run.until(over + 100)
    // A bar not played whole is neither clean nor slipped on.
    expect(run.slips()).toEqual(loop === TO_THE_END ? { 1: 0 } : {})
    // The beat never skips, and every bar has four.
    const beats = run.clicks.filter(({ at }) => at < over)
    expect(beats.map(({ at, kind }) => [at - zero, kind])).toEqual(
      beats.map((_, i) => [(i - 3) * 1000, i % 4 === 0 ? 'bar' : 'beat']),
    )
    expect(beats).toHaveLength((over - zero) / 1000 + 3)
    for (const { at, setAt } of [...beats, ...run.notes]) {
      expect(at).toBeGreaterThanOrEqual(setAt + LAG_MS)
    }
  })

  it('shows the count for the beats that are missing', async () => {
    const run = await pickup(TO_THE_END, true)
    const zero = run.start(3000)
    run.pass(zero, 5)
    const counts = [5, 6, 7, 8].map((i) => {
      run.until(zero + i * 1000 + 300)
      return run.clock()
    })
    expect(counts.map((clock) => clock?.count)).toEqual([1, 2, 3, 0])
    expect(counts.at(-1)?.phase).toBe('playing')
  })

  it('keeps the beat when Loop without count-in is switched on the way', async () => {
    const run = await pickup(TO_THE_END, false)
    const zero = run.start(3000)
    run.pass(zero, 3)
    run.state().pickOption('straightOn', true)
    run.press(zero + 3000, KEYS[6]!)
    run.press(zero + 4000, KEYS[7]!)
    run.pass(zero + 8000, 5)
    run.until(zero + 13_100)
    expect(run.slips()).toEqual({ 1: 0 })
  })

  it('takes its first note a little early, going straight on', async () => {
    const run = await pickup(UNTIL_PICKUP, true)
    const zero = run.start(3000)
    run.pass(zero, 4)
    run.press(zero + 4000 - ON_BEAT_MS + 5, KEYS[3]!)
    const { follow } = run.open().session!
    expect(isBeat(follow) && [...follow.hit]).toEqual([0])
    expect(run.slips()).toEqual({})
  })

  it('counts back in to it for who changes the speed there', async () => {
    const run = await pickup(TO_THE_END, false)
    const zero = run.start(3000)
    run.pass(zero, 1)
    run.state().pickSpeed(50)
    expect(run.open().session?.spots[0]?.at).toBe(0.75)
    run.clicks.length = 0
    const slow = run.start(6000)
    run.until(slow - 20)
    expect(run.clock()).toEqual({ phase: 'counting', count: 3 })
  })
})

describe('Early and late', () => {
  it('says how far off each note was, and marks nothing for it', async () => {
    const { start, press, until, open, slips } = await right(1)
    const zero = start(4000)
    const offs = [-150, 0, 150, 40]
    offs.forEach((off, i) => press(zero + i * 1000 + off, KEYS[4 + i]!))
    const { follow } = open().session!
    if (!isBeat(follow)) throw new Error('not in time')
    expect([...follow.offs.values()]).toEqual(offs)
    until(zero + 4100)
    expect(slips()).toEqual({ 1: 0 })
    // Still there while the next pass is counted in.
    const before = open().session?.before
    expect(before && isBeat(before.follow) && before.follow.offs.size).toBe(4)
  })

  it('has nothing to say of a note that went by', async () => {
    const { start, play, open } = await right(1)
    play(start(4000), 1, [1])
    const { follow } = open().session!
    expect(isBeat(follow) && [...follow.offs.keys()]).toEqual([0, 2, 3])
  })
})

describe('Wait when I stall', () => {
  const stalling = async (...bars: [from?: number, to?: number]) => {
    const run = await right(...bars)
    run.state().pickOption('stallWaits', true)
    return run
  }

  it('stops after a whole bar without a key, and counts back in from it', async () => {
    const run = await stalling()
    const { start, play, until, open, clock, slips, cancel, backIn } = run
    const zero = start(4000)
    // Lost in the first bar, and nothing in the second.
    play(zero, 1, [2, 3])
    until(zero + 7900)
    expect(clock()?.phase).toBe('playing')
    cancel.mockClear()
    until(zero + 8040)
    expect(cancel).toHaveBeenCalled()
    expect(clock()).toEqual({ phase: 'counting', count: 1 })
    expect(open().session?.because).toBe('stalled')
    expect(open().session?.spots[0]?.bar).toBe(1)
    // Nobody is marked for stopping, until they play on.
    expect(slips()).toEqual({})
    const again = backIn()
    KEYS.slice(4).forEach((key, i) => {
      run.press(again + i * 1000, key)
      if (i === 0) expect(slips()).toEqual({ 0: 2 })
    })
    until(again + 12_100)
    vi.advanceTimersByTime(LOOP_PAUSE_MS)
    expect(open().map).toEqual({ next: { from: 0, to: 0 } })
    expect(slips()).toEqual({ 0: 2, 1: 0, 2: 0, 3: 0 })
  })

  it('counts in once, and then stands still', async () => {
    const { start, play, until, clock, open, slips, clicks } = await stalling()
    const zero = start(4000)
    play(zero, 1)
    // 8 s, a bar counted in, and the bar again.
    until(zero + 16_600)
    expect(clock()).toEqual({ phase: 'ready', count: 0 })
    expect(open().session?.spots[0]?.bar).toBe(1)
    const { length } = clicks
    until(zero + 40_000)
    expect(clicks).toHaveLength(length)
    expect(slips()).toEqual({ 0: 0 })
  })

  it('goes on for one note left out, or only wrong ones played', async () => {
    const { start, play, until, press, clock, slips } = await stalling()
    const zero = start(4000)
    play(zero, 1, [3])
    press(zero + 5000, 30)
    until(zero + 8300)
    expect(clock()?.phase).toBe('playing')
    expect(slips()).toMatchObject({ 0: 1 })
  })

  it('goes on for a key ahead of all the notes of its bar', async () => {
    // Only the third quarter of the second bar has a note.
    const run = await setup({
      ...TUNE,
      notes: TUNE.notes.filter(({ at, bar }) => bar !== 1 || at === 1.5),
    })
    run.state().pickHands('right')
    run.state().pickPace('time')
    run.state().pickSpeed(100)
    run.state().pickOption('stallWaits', true)
    const zero = run.start(4000)
    KEYS.slice(0, 4).forEach((key, i) => run.press(zero + i * 1000, key))
    run.press(zero + 4300, 30)
    run.until(zero + 8300)
    expect(run.clock()?.phase).toBe('playing')
  })

  it('is no clean pass of a loop', async () => {
    const run = await stalling(1, 2)
    run.state().pickSpeed(95)
    run.state().pickOption('climbs', true)
    const quarter = 1000 / 0.95
    const keys = KEYS.slice(4, 12)
    const pass = (zero: number, from = 0, to = 8) =>
      keys.forEach((key, i) => {
        if (i >= from && i < to) run.press(zero + (i - from) * quarter, key)
      })
    let zero = run.start(4 * quarter)
    for (let i = 0; i < 2; i++) {
      pass(zero)
      zero += 12 * quarter
    }
    pass(zero, 0, 4)
    run.until(zero + 8 * quarter + 40)
    expect(run.open().session?.because).toBe('stalled')
    zero = run.backIn() - 4000 + 4 * quarter
    pass(zero, 4)
    run.until(zero + 4 * quarter + 300)
    expect(run.open().session?.spots[0]?.bar).toBe(1)
    expect(speedOf(run.open())).toBe(95)
    expect(run.slips()).toEqual({ 1: 0, 2: 0 })
  })

  it('takes a sleep for a sleep', async () => {
    const run = await stalling()
    run.play(run.start(4000), 1)
    run.sleep(9000)
    run.until(run.time() + 50)
    expect(run.clock()).toEqual({ phase: 'ready', count: 0 })
    expect(run.open().session?.because).toBeNull()
    expect(run.slips()).toEqual({ 0: 0 })
  })

  it('goes on without it', async () => {
    const { start, play, until, clock } = await right()
    const zero = start(4000)
    play(zero, 1)
    until(zero + 12_100)
    expect(clock()?.phase).toBe('playing')
  })
})

describe('Repeats', () => {
  // Bars 0 and 1, then 0 again with the second ending, bar 2; and bar 3.
  const REPEATED = { ...TUNE, order: [0, 1, 0, 2, 3] }
  const PLAYED = [0, 1, 0, 2, 3].flatMap((bar) =>
    KEYS.slice(bar * 4, bar * 4 + 4),
  )
  const repeating = async (pace: 'waits' | 'time') => {
    const run = await setup(REPEATED)
    run.state().pickHands('right')
    run.state().pickSpeed(100)
    run.state().pickPace(pace)
    run.state().pickRepeats(true)
    return run
  }
  const tap = (run: Awaited<ReturnType<typeof setup>>, ...keys: number[]) => {
    for (const key of keys) {
      run.sleep(400)
      run.hold(key)
      run.hold()
    }
  }

  it('are played out only when asked for', async () => {
    const run = await setup(REPEATED)
    expect(
      run
        .open()
        .session?.spots.map(({ bar }) => bar)
        .at(-1),
    ).toBe(3)
    run.state().pickRepeats(true)
    expect(run.saved.state.pieces[0]?.choices?.repeats).toBe(true)
    expect(
      run
        .open()
        .session?.spots.map(({ bar }) => bar)
        .at(-1),
    ).toBe(4)
  })

  it('wait for the player, with the right ending', async () => {
    const run = await repeating('waits')
    tap(run, ...PLAYED)
    expect(run.open().session?.follow).toMatchObject({ done: true, slips: 0 })
    vi.advanceTimersByTime(5000)
    expect(run.open().map).toEqual({ next: null })
    expect(run.slips()).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 })
  })

  it('have one mark to a bar, whichever time it went wrong', async () => {
    const run = await repeating('waits')
    tap(run, ...PLAYED.slice(0, 8))
    expect(run.slips()).toEqual({ 0: 0, 1: 0 })
    tap(run, 61, ...PLAYED.slice(8))
    expect(run.slips()).toEqual({ 0: 1, 1: 0, 2: 0, 3: 0 })
    // Clean twice in one pass is one clean pass of three.
    for (const clean of [1, 2, 0]) {
      vi.advanceTimersByTime(5000)
      run.state().playAgain()
      tap(run, ...PLAYED)
      expect(run.saved.state.pieces[0]?.marks?.[0]).toMatchObject({ clean })
    }
    expect(run.slips()[0]).toBe(0)
  })

  it('go by in time, count-in and all', async () => {
    const run = await repeating('time')
    const zero = run.start(4000)
    PLAYED.forEach((key, i) => i !== 9 && run.press(zero + i * 1000, key))
    run.until(zero + 20_100)
    expect(run.slips()).toEqual({ 0: 1, 1: 0, 2: 0, 3: 0 })
    // The left hand's, which the app plays, comes twice as well.
    expect(run.notes.map(({ midi }) => midi)).toEqual([
      ...[43, 50, 44, 50, 43, 50, 45, 50, 46, 50],
    ])
    expect(run.clicks.filter(({ kind }) => kind === 'bar')).toHaveLength(6)
  })

  it('have one mistake at their bar line mark one bar', async () => {
    const run = await repeating('time')
    const zero = run.start(4000)
    // The last note before going back, played as the first one after it; and the
    // last of the second ending so late that it lands in the next bar.
    PLAYED.forEach((key, i) => {
      const late = i === 15 ? 900 : 0
      run.press(zero + i * 1000 + late, i === 7 ? 60 : key)
    })
    run.until(zero + 20_100)
    expect(run.slips()).toEqual({ 0: 0, 1: 1, 2: 1, 3: 0 })
  })

  it('keep the bars a hand rests in when something is picked first', async () => {
    const run = await setup({
      ...REPEATED,
      notes: TUNE.notes.filter(({ bar, staff }) => bar > 0 || staff === 1),
    })
    run.state().pickHands('right')
    run.state().pickPace('time')
    run.state().pickRepeats(true)
    run.state().pickSpeed(100)
    const zero = run.start(4000)
    run.until(zero + 4000)
    expect(run.notes[0]).toMatchObject({ midi: 43, at: zero })
    expect(run.open().session?.follow.position).toBe(0)
  })

  it('are left out of a loop', async () => {
    const run = await repeating('waits')
    run.state().pickBars({ from: 0, to: 1 })
    expect(run.open().session?.piece.order).toBeNull()
    expect(run.open().session?.spots.map(({ bar }) => bar)).toEqual([
      ...[0, 0, 0, 0, 1, 1, 1, 1],
    ])
    run.state().pickBars(null)
    expect(run.open().session?.piece.order).toEqual(REPEATED.order)
  })

  it('come and go at the same place on the page', async () => {
    const run = await repeating('waits')
    tap(run, ...PLAYED.slice(0, 12))
    // In the second ending: the fourth bar played, the third on the page.
    const at = () => {
      const { spots, follow } = run.open().session!
      return spots[follow.position]?.bar
    }
    expect(at()).toBe(3)
    run.state().pickRepeats(false)
    expect(at()).toBe(2)
    run.state().pickRepeats(true)
    expect(at()).toBe(3)
  })

  it('stall in the bar played, and count it once', async () => {
    const run = await repeating('time')
    run.state().pickOption('stallWaits', true)
    const zero = run.start(4000)
    // The first bar right the first time, and not at all the second.
    PLAYED.slice(0, 8).forEach((key, i) => run.press(zero + i * 1000, key))
    run.until(zero + 12_040)
    expect(run.open().session?.because).toBe('stalled')
    expect(run.open().session?.spots[0]?.bar).toBe(2)
    const again = run.clicks.findLast(({ kind }) => kind === 'bar')!.at + 4000
    PLAYED.slice(8).forEach((key, i) =>
      run.press(again + i * 1000, i === 0 ? 61 : key),
    )
    run.until(again + 12_100)
    expect(run.slips()).toEqual({ 0: 1, 1: 0, 2: 0, 3: 0 })
  })
})

describe('a fermata', () => {
  // Over the last note of bar 1, which both hands go on from together.
  const HELD: WrittenPiece = {
    ...TUNE,
    bars: TUNE.bars.map((bar, i) =>
      i === 1 ? { ...bar, fermatas: [{ at: 1.75, length: 0.25 }] } : bar,
    ),
  }
  const held = async (
    from = 0,
    to = 3,
    options: { straightOn?: boolean; hands?: 'left' | 'right' } = {},
  ) => {
    const run = await setup(HELD)
    run.state().pickHands(options.hands ?? 'right')
    run.state().pickPace('time')
    run.state().pickSpeed(100)
    if (to < 3) run.state().pickBars({ from, to })
    if (options.straightOn) run.state().pickOption('straightOn', true)
    const play = (zero: number, first: number, last: number) => {
      for (let i = first; i <= last; i++) {
        run.press(zero + (i - from * 4) * 1000, KEYS[i]!)
      }
    }
    return { ...run, play }
  }

  it.each([
    ['long after', 9000],
    ['as written', 1000],
    ['before it is over', 600],
  ])('goes on with the next note, %s', async (_, after) => {
    const { start, play, until, clicks, notes, slips, open, press } =
      await held()
    const zero = start(4000)
    play(zero, 0, 7)
    const resumed = zero + 7000 + after
    until(resumed - 10)
    // The band is on the next note once the held one is over as written.
    expect(open().session?.follow.position).toBe(after <= 1000 ? 7 : 8)
    // No beat through the hold, nor anything from after it.
    expect(clicks.at(-1)?.at).toBe(zero + 7000)
    expect(notes.at(-1)).toMatchObject({ midi: 50, at: zero + 7500 })
    press(resumed, KEYS[8]!)
    until(resumed + 950)
    // What is written with it is heard as soon as the speaker can, and the beat is
    // the player's.
    expect(notes.at(-1)).toMatchObject({ midi: 45, at: resumed + LAG_MS })
    expect(clicks.at(-1)?.at).toBe(resumed + 1000)
    for (let i = 9; i < 16; i++) press(resumed + (i - 8) * 1000, KEYS[i]!)
    until(resumed + 8100)
    expect(slips()).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 })
  })

  it('over a note and the rest after it is ended by one key', async () => {
    const run = await setup({
      ...TUNE,
      notes: TUNE.notes.filter(
        ({ at, staff }) => staff === 0 && !(at > 1 && at < 2),
      ),
      bars: TUNE.bars.map((each, i) => ({
        ...each,
        ...(i === 1 && {
          fermatas: [
            { at: 1, length: 0.25 },
            { at: 1.25, length: 0.75 },
          ],
        }),
      })),
    })
    run.state().pickHands('right')
    run.state().pickPace('time')
    run.state().pickSpeed(100)
    const zero = run.start(4000)
    for (let i = 0; i < 5; i++) run.press(zero + i * 1000, KEYS[i]!)
    const on = zero + 12_000
    for (let i = 8; i < 16; i++) run.press(on + (i - 8) * 1000, KEYS[i]!)
    run.until(on + 8100)
    expect(run.slips()).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 })
  })

  it('has a wrong key as a slip, and still waits', async () => {
    const { start, play, press, until, slips } = await held()
    const zero = start(4000)
    play(zero, 0, 7)
    press(zero + 12_000, 61)
    press(zero + 15_000, KEYS[8]!)
    press(zero + 16_000, KEYS[9]!)
    until(zero + 16_500)
    expect(slips()).toEqual({ 0: 0, 1: 0, 2: 1 })
  })

  it('is not ended by the next note while the held one isn’t played', async () => {
    const { start, play, press, until, slips, open } = await held()
    const zero = start(4000)
    play(zero, 0, 6)
    press(zero + 7100, KEYS[8]!)
    press(zero + 7180, KEYS[7]!)
    until(zero + 7700)
    expect(open().session?.follow.position).toBe(7)
    expect(slips()[1]).toBe(1)
  })

  it('goes on past a held note that never came', async () => {
    const { start, play, press, until, slips, clicks } = await held()
    const zero = start(4000)
    play(zero, 0, 6)
    press(zero + 11_000, KEYS[8]!)
    until(zero + 11_900)
    expect(clicks.at(-1)?.at).toBe(zero + 12_000)
    expect(slips()).toMatchObject({ 1: 1 })
  })

  it('waits for who has left, without a sound', async () => {
    const { start, play, until, clicks, open } = await held()
    const zero = start(4000)
    play(zero, 0, 7)
    const before = clicks.length
    until(zero + 600_000)
    expect(clicks).toHaveLength(before)
    expect(open().map).toBeNull()
    expect(open().session?.follow.position).toBe(8)
  })

  it('lasts twice as long where the app goes on', async () => {
    // The left hand is held, and the right one has the next note.
    const piece = {
      ...HELD,
      notes: HELD.notes.filter(({ at, staff }) => staff === 0 || at !== 2),
    }
    const run = await setup(piece)
    run.state().pickHands('left')
    run.state().pickPace('time')
    run.state().pickSpeed(100)
    const zero = run.start(4000)
    for (const [ms, key] of [
      [0, 43],
      [3500, 50],
      [4000, 44],
      [7500, 50],
      [12_500, 50],
      [13_000, 46],
      [16_500, 50],
    ] as const) {
      run.press(zero + ms, key)
    }
    run.until(zero + 17_100)
    expect(run.notes.find(({ midi }) => midi === KEYS[8])?.at).toBe(zero + 9000)
    expect(run.slips()).toEqual({ 0: 0, 1: 0, 2: 0, 3: 0 })
  })

  it.each([false, true])(
    'waits in a loop too, each time round (without a count-in: %s)',
    async (straightOn) => {
      const { start, play, clicks, slips, press, until } = await held(1, 2, {
        straightOn,
      })
      let zero = start(4000)
      for (let pass = 0; pass < 3; pass++) {
        play(zero, 4, 7)
        const resumed = zero + 6000
        for (let i = 8; i < 12; i++) {
          press(resumed + (i - 8) * 1000, KEYS[i]!)
        }
        zero = resumed + 4000 + (straightOn ? 0 : 4000)
      }
      until(zero - 500)
      expect(slips()).toEqual({ 1: 0, 2: 0 })
      expect(clicks.filter(({ at }) => at > zero - 1000)).toEqual([])
    },
  )

  it('at the end of a loop makes its last note longer', async () => {
    const { start, play, until, clicks } = await held(1, 1)
    const zero = start(4000)
    play(zero, 4, 7)
    until(zero + 5500)
    expect(clicks.slice(-2).map(({ kind, at }) => [kind, at - zero])).toEqual([
      ['beat', 3000],
      ['bar', 5000],
    ])
  })
})

describe('trouble notes', () => {
  const trouble = ({
    saved,
  }: Pick<Awaited<ReturnType<typeof setup>>, 'saved'>) =>
    (saved.state.pieces[0]?.trouble ?? []).map(({ midi, slips, clean }) => [
      midi,
      slips,
      clean,
    ])

  it('are the ones left out, and those a wrong key was for', async () => {
    const run = await right()
    const zero = run.start(4000)
    run.press(zero, KEYS[0]!)
    run.press(zero + 1000, 61) // for 62
    run.press(zero + 3000, KEYS[3]!) // without 64
    expect(trouble(run)).toEqual([
      [62, 1, 0],
      [64, 1, 0],
    ])
  })

  it('add up in a loop, and clear after three times right', async () => {
    const run = await right(0)
    let zero = run.start(4000)
    for (let i = 0; i < 3; i++, zero += 8000) run.play(zero, 1, [2])
    run.until(zero - 3900)
    expect(trouble(run)).toEqual([[64, 3, 0]])
    for (let i = 0; i < 2; i++, zero += 8000) run.play(zero)
    expect(trouble(run)).toEqual([[64, 3, 2]])
    run.play(zero)
    expect(trouble(run)).toEqual([])
  })

  it('aren’t those nobody was there for', async () => {
    const run = await right()
    const zero = run.start(4000)
    run.play(zero)
    run.until(zero + 16_500)
    expect(trouble(run)).toEqual([])
  })

  it('from before a stall count once the player goes on', async () => {
    const run = await right()
    run.state().pickOption('stallWaits', true)
    const zero = run.start(4000)
    run.play(zero, 1, [2, 3])
    run.until(zero + 8040)
    expect(trouble(run)).toEqual([])
    const again = run.backIn()
    run.press(again, KEYS[4]!)
    run.press(again + 1000, KEYS[5]!)
    expect(trouble(run)).toEqual([
      [64, 1, 0],
      [65, 1, 0],
    ])
  })

  it('are shown or not without stopping the music', async () => {
    const run = await right()
    const zero = run.start(4000)
    run.play(zero)
    run.state().pickOption('trouble', true)
    expect(run.clock()?.phase).toBe('playing')
    expect(run.saved.state.pieces[0]?.choices?.trouble).toBe(true)
  })
})

describe('a note tapped for its finger number', () => {
  it('stands still in the same bar, and no key starts it again', async () => {
    const run = await right()
    const zero = run.start(4000)
    run.play(zero)
    run.until(zero + 4500)
    expect(run.clock()?.phase).toBe('playing')

    run.state().ringNote(TUNE.notes[5]!)
    expect(run.clock()).toEqual({ phase: 'ready', count: 0 })
    const { spots, follow } = run.open().session!
    expect(spots[follow.position]?.bar).toBe(1)
    run.hold(69)
    run.hold()
    run.state().putFinger(3)
    run.until(run.time() + 10_000)
    expect(run.clock()?.phase).toBe('ready')
    expect(run.slips()).toEqual({ 0: 0 })

    run.state().ringNote(null)
    run.hold(69)
    expect(run.clock()?.phase).toBe('counting')
  })
})

describe('a loop from a pickup bar', () => {
  const MIDIS = [60, 62, 64, 65, 67, 69, 71, 72, 74]
  // A bar of one quarter, a full one, and one with as many notes as given.
  const pickupBar = (last: number): WrittenPiece => ({
    notes: MIDIS.slice(0, 5 + last).map((midi, i) =>
      written({ at: i / 4, midi, bar: Math.ceil(i / 4) }),
    ),
    bars: [
      { ...four(0), length: 1 / 4 },
      four(1 / 4),
      { ...four(5 / 4), length: last / 4 },
    ],
    parts: [PIANO],
  })

  it.each([
    ['before a full last bar', 4, true],
    ['before a full last bar, counted in', 4, false],
    ['before a last bar short of it', 3, true],
    ['before a last bar short of it, counted in', 3, false],
  ])('goes around in whole bars %s', async (_, last, straightOn) => {
    const piece = pickupBar(last)
    const run = await setup(piece)
    run.state().pickHands('right')
    run.state().pickPace('time')
    run.state().pickSpeed(100)
    run.state().pickBars({ from: 0, to: 2 })
    run.state().pickOption('straightOn', straightOn)
    const zero = run.start(3000)
    piece.notes.forEach(({ midi }, i) => run.press(zero + i * 1000, midi))
    run.until(zero + 17_500)
    const strong = run.clicks.flatMap(({ kind, at }) =>
      kind === 'bar' ? [(at - zero) / 1000] : [],
    )
    expect(strong.length).toBeGreaterThan(4)
    expect(strong.map((at) => (at - 1) % 4)).toEqual(
      strong.map(() => expect.closeTo(0)),
    )
  })
})

describe('a part of a bar', () => {
  const cut = async (bars: BarRange) => {
    const run = await right()
    run.state().pickBars(bars)
    run.state().pickOption('stallWaits', true)
    return run
  }

  it('is no silent bar where a loop begins inside it', async () => {
    const run = await cut({ from: 0, start: 0.75, to: 1 })
    const zero = run.start(3000)
    run.press(zero + 1000, KEYS[4]!)
    run.press(zero + 2000, KEYS[5]!)
    run.until(zero + 2500)
    expect(run.clock()?.phase).toBe('playing')
  })

  it('is none where the piece begins with it', async () => {
    const run = await setup({
      ...TUNE,
      notes: KEYS.slice(0, 9).map((midi, i) =>
        written({ at: i / 4, midi, bar: Math.ceil(i / 4) }),
      ),
      bars: [{ ...four(0), length: 1 / 4 }, four(1 / 4), four(5 / 4)],
    })
    run.state().pickPace('time')
    run.state().pickSpeed(100)
    run.state().pickOption('stallWaits', true)
    const zero = run.start(3000)
    run.press(zero + 1000, KEYS[1]!)
    run.until(zero + 1500)
    expect(run.clock()?.phase).toBe('playing')
  })

  it('is none where it ends the loop, and gets its mark', async () => {
    const run = await cut({ from: 0, to: 1, end: 0.25 })
    const zero = run.start(4000)
    run.play(zero)
    run.until(zero + 5100)
    expect(run.open().session?.because).not.toBe('stalled')
    expect(run.slips()).toEqual({ 0: 0, 1: 1 })
  })

  it('stands ready at the start again when nobody plays at all', async () => {
    const run = await cut({ from: 0, start: 0.75, to: 1 })
    const zero = run.start(3000)
    run.until(zero + 6000)
    expect(run.clock()?.phase).toBe('ready')
    expect(run.open().session?.spots[0]?.bar).toBe(0)
    expect(run.slips()).toEqual({})
  })
})

describe('where a loop goes straight around', () => {
  const straight = async (piece: WrittenPiece, to: number, on: boolean) => {
    const run = await setup(piece)
    run.state().pickHands('right')
    run.state().pickPace('time')
    run.state().pickSpeed(100)
    run.state().pickBars({ from: 0, to })
    run.state().pickOption('straightOn', on)
    return run
  }

  it.each([false, true])(
    'a first note counted in has its full time (%s)',
    async (on) => {
      // Sixteenths right before the end.
      const run = await straight(
        {
          ...TUNE,
          notes: [
            ...[0, 1, 2].map((i) => written({ at: i / 4, midi: KEYS[i]! })),
            ...[0, 1, 2, 3].map((i) =>
              written({ at: 0.75 + i / 16, midi: 65 + i }),
            ),
            written({ at: 1, midi: 72 }),
          ],
        },
        0,
        on,
      )
      const zero = run.start(4000)
      run.press(zero + 150, KEYS[0]!)
      run.press(zero + 1000, KEYS[1]!)
      expect(run.slips()).toEqual({})
    },
  )

  it.each([
    ['inside it', 1, true],
    ['at its end, counted in', 0, false],
    ['at its end', 0, true],
  ])('a note out of its time is one slip %s', async (_, to, on) => {
    const bars = TUNE.bars.map((bar) => ({ ...bar, tempo: 120 }))
    const run = await straight({ ...TUNE, bars }, to, on)
    const zero = run.start(2000)
    for (let i = 0; i < 3; i++) run.press(zero + i * 500, KEYS[i]!)
    run.press(zero + 1500 + 320, KEYS[3]!)
    const second = zero + (on ? 2000 : 4000)
    for (let i = 0; i < 4; i++) {
      run.press(second + i * 500, KEYS[to * 4 + i]!)
    }
    run.until(second + 2050)
    const slips: number[] = Object.values(run.slips())
    expect(slips.reduce((a, b) => a + b, 0)).toBe(1)
  })

  it.each([false, true])(
    'a silent last bar is a stall all the same (%s)',
    async (on) => {
      const run = await right(1, 2)
      run.state().pickOption('stallWaits', true)
      run.state().pickOption('straightOn', on)
      const zero = run.start(4000)
      run.play(zero)
      run.until(zero + 8040)
      expect(run.open().session?.because).toBe('stalled')
      expect(run.open().session?.spots[0]?.bar).toBe(2)
    },
  )

  it('a loop of one bar counts back in after a silent pass', async () => {
    const run = await right(1)
    run.state().pickOption('stallWaits', true)
    run.state().pickOption('straightOn', true)
    const zero = run.start(4000)
    run.play(zero)
    run.until(zero + 8040)
    expect(run.clock()?.phase).toBe('counting')
  })
})

describe('the end of a piece in time', () => {
  it('still leads to the map after a note was tapped there', async () => {
    const run = await right()
    const zero = run.start(4000)
    run.play(zero, 4)
    run.until(zero + 16_300)
    expect(run.open().map).toBeNull()
    run.state().ringNote(TUNE.notes[5]!)
    run.state().putFinger(3)
    // Not while it is open.
    vi.advanceTimersByTime(LOOP_PAUSE_MS + 100)
    run.until(run.time() + 2000)
    expect(run.open().map).toBeNull()
    run.state().ringNote(null)
    vi.advanceTimersByTime(LOOP_PAUSE_MS + 100)
    expect(run.open().map).not.toBeNull()
  })
})
