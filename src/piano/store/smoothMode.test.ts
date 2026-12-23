// Smooth through the store (PIANO.md §6.10): the chain from chord to chord, where
// its results land, and all it must leave alone.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  builtInPresets,
  builtInScalePresets,
  DEFAULT_PRACTICE_SETTINGS,
  isSmoothPrompt,
  type PracticeSettings,
  type SmoothPrompt,
} from '../practice'
import {
  AppStorage,
  PersistedBestStreak,
  PersistedComboStats,
  PersistedDailyActivity,
  PersistedPresetProgress,
} from '../storage'
import { fakeBrowser } from '../../shared/testing'
import { createPracticeStore } from './practiceStore'

const ADVANCE = DEFAULT_PRACTICE_SETTINGS.autoAdvanceMs
const STALL = DEFAULT_PRACTICE_SETTINGS.judgmentDelayMs
const NAMED = {
  attempts: 6,
  firstTrySuccesses: 6,
  recentOutcomes: Array.from({ length: 6 }, () => 'first-try' as const),
  timeToCorrectMs: [1_000],
}

function seededRng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

// Major triads with all twelve passed, unless told otherwise.
function setup(
  passed = Array.from({ length: 12 }, (_, i) => i),
  randomRootNames = false,
  overrides: Partial<PracticeSettings> = {},
) {
  const storage = new AppStorage(fakeBrowser().open())
  storage.update((state) => ({ ...state, comboStats: { '0:maj:any': NAMED } }))
  const progress = new PersistedPresetProgress(storage)
  for (const preset of ['major-triads', 'minor-triads']) {
    progress.set(preset, {
      unlockedCount: 12,
      masteredIndices: passed,
      setAsideIndices: [],
    })
  }
  const store = createPracticeStore({
    presets: (key) => [...builtInPresets(key), ...builtInScalePresets()],
    stats: new PersistedComboStats(storage),
    activity: new PersistedDailyActivity(storage),
    bestStreak: new PersistedBestStreak(storage),
    progress,
    settings: () => ({
      ...DEFAULT_PRACTICE_SETTINGS,
      randomRootNames,
      ...overrides,
    }),
    rng: seededRng(3),
    memory: { load: () => ({ presetId: 'major-triads' }), save: () => {} },
  })
  const asked = (): SmoothPrompt => {
    const { prompt } = store.getState()
    if (prompt === null || !isSmoothPrompt(prompt)) throw new Error('no chain')
    return prompt
  }
  const play = (notes: readonly number[]) => {
    const held = new Set<number>()
    for (const note of notes) {
      held.add(note)
      store.getState().onHeldChange(new Set(held))
    }
  }
  const lift = () => store.getState().onHeldChange(new Set())
  const hold = (notes: readonly number[]) =>
    store.getState().onHeldChange(new Set(notes))
  const next = () => {
    lift()
    vi.advanceTimersByTime(ADVANCE)
  }
  // The shape asked for, an octave up: the right chord, farther off.
  const playFar = () => {
    play(asked().example.map((note) => note + 12))
    vi.advanceTimersByTime(STALL)
    lift()
  }
  const begin = () => {
    store.getState().setMode('smooth')
    store.getState().start()
  }
  return { storage, store, asked, play, hold, lift, next, playFar, begin }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('the chain', () => {
  it('starts on any close shape, which is neither timed nor counted', () => {
    const { store, storage, asked, play, next, begin } = setup()
    const before = JSON.stringify(storage.state)
    begin()
    expect(store.getState().awaitingReady).toBe(false)
    expect(asked().smooth).toEqual({ from: null, shapes: [], home: null })
    const played = asked().example.map((note) => note - 12)
    const { displayName } = asked()
    play(played)
    expect(store.getState()).toMatchObject({
      phase: 'advancing',
      pace: null,
      done: 0,
    })
    expect(JSON.stringify(storage.state)).toBe(before)
    next()
    expect(asked().smooth.from).toMatchObject({
      name: displayName,
      notes: played,
    })
  })

  it('goes on from the shape that was played, not the one it had in mind', () => {
    const { store, asked, play, next, begin } = setup()
    begin()
    play(asked().example)
    next()
    // Until there are two shapes as near, then the second of them.
    while (asked().smooth.shapes.length < 2) {
      play(asked().example)
      next()
    }
    const other = asked().smooth.shapes[1]!
    play(other)
    expect(store.getState().phase).toBe('advancing')
    next()
    expect(asked().smooth.from?.notes).toEqual(other)
  })

  it('asks a right chord farther off again, and shows the shape in the end', () => {
    const { store, asked, play, next, playFar, begin } = setup()
    begin()
    play(asked().example)
    next()
    const { from } = asked().smooth
    playFar()
    expect(store.getState()).toMatchObject({
      missCount: 1,
      hint: { kind: 'farther' },
    })
    playFar()
    playFar()
    expect(store.getState().hint).toEqual({
      kind: 'reveal',
      notes: asked().example,
      farther: true,
    })
    expect(asked().smooth.from).toEqual(from)
  })

  it('lets the notes two chords share stay down, and waits for the others', () => {
    const { store, asked, play, hold, next, begin } = setup()
    const shared = () =>
      (asked().smooth.from?.notes ?? []).filter((note) =>
        asked().example.includes(note),
      )
    begin()
    // The last shape stays down through the flash and into the next chord,
    // until the two share a note.
    for (;;) {
      play(asked().example)
      vi.advanceTimersByTime(ADVANCE)
      expect(store.getState().phase).toBe('awaiting-release')
      if (shared().length > 0) break
      next()
    }
    const down = shared()
    hold(down)
    expect(store.getState().phase).toBe('armed')
    for (const note of asked().example) {
      if (!down.includes(note)) down.push(note)
      hold(down)
    }
    expect(store.getState()).toMatchObject({ phase: 'advancing', missCount: 0 })
  })

  it('waits for a note to be played, however many are left down', () => {
    const { store, asked, play, hold, next, begin } = setup()
    store.getState().setSessionLength({ unit: 'prompts', value: null })
    begin()
    // The lowest note in a left hand's octave as well, until the next chord
    // has that note too.
    const down = () => {
      const low = asked().smooth.from!.notes[0]!
      return asked().example.includes(low) ? [low - 24, low - 12, low] : []
    }
    do {
      if (store.getState().phase !== 'armed') next()
      const low = asked().example[0]!
      play([low - 24, low - 12, ...asked().example])
      vi.advanceTimersByTime(ADVANCE)
    } while (down().length === 0 && store.getState().done < 100)
    hold(down())
    vi.advanceTimersByTime(STALL * 4)
    expect(store.getState()).toMatchObject({ phase: 'armed', missCount: 0 })
    hold([...down(), ...asked().example])
    expect(store.getState()).toMatchObject({ phase: 'advancing', missCount: 0 })
  })

  it('lets a farther shape be put right with its shared notes held', () => {
    const { store, asked, play, hold, next, begin } = setup()
    begin()
    play(asked().example)
    next()
    // The lowest note an octave up: the same chord, one inversion on.
    const [low, ...rest] = asked().example
    const far = [...rest, low! + 12]
    play(far)
    vi.advanceTimersByTime(STALL)
    expect(store.getState().hint?.kind).toBe('farther')
    hold(rest)
    expect(store.getState().phase).toBe('armed')
    vi.advanceTimersByTime(STALL * 4)
    expect(store.getState().missCount).toBe(1)
    // The same one again is another miss, whichever finger came up between.
    hold(far)
    vi.advanceTimersByTime(STALL)
    expect(store.getState().missCount).toBe(2)
    hold(rest)
    hold([low!, ...rest])
    expect(store.getState()).toMatchObject({ phase: 'advancing', missCount: 2 })
  })

  it('counts one miss for one try, however raggedly it is let go', () => {
    const { store, asked, play, hold, next, begin } = setup(undefined, false, {
      allowOctaveDoubling: false,
    })
    begin()
    play(asked().example)
    next()
    const [low, middle, high] = asked().example as [number, number, number]
    const doubled = [low - 12, low, middle]
    hold(doubled.slice(1))
    hold(doubled)
    expect(store.getState().missCount).toBe(1)
    hold([low - 12, low])
    vi.advanceTimersByTime(STALL * 4)
    expect(store.getState().missCount).toBe(1)
    hold([low])
    hold([low, middle, high])
    expect(store.getState().phase).toBe('advancing')
  })

  it('takes the shown shape in another octave, where a keyboard ends', () => {
    const { store, asked, play, lift, next, playFar, begin } = setup()
    begin()
    play(asked().example)
    next()
    const { home } = asked().smooth.from!
    playFar()
    playFar()
    playFar()
    const low = asked().example.map((note) => note - 12)
    // Another shape is still a farther one.
    play([...asked().example.slice(1), asked().example[0]! + 12])
    vi.advanceTimersByTime(STALL)
    expect(store.getState().phase).toBe('missed')
    lift()
    play(low)
    expect(store.getState().phase).toBe('advancing')
    next()
    // The chain goes on from there, and stays there.
    expect(asked().smooth.from).toMatchObject({ notes: low, home: home - 12 })
  })

  it('starts again in the middle, uncounted, and goes on from there', () => {
    const { store, asked, play, next, begin } = setup([0, 2, 4])
    store.getState().setSessionLength({ unit: 'prompts', value: null })
    begin()
    play(asked().example)
    next()
    const { home } = asked().smooth.from!
    for (let i = 0; i < 40 && asked().smooth.from !== null; i++) {
      play(asked().example)
      next()
    }
    const { done } = store.getState()
    expect(asked().smooth).toMatchObject({ from: null, home })
    const { example, displayName } = asked()
    play(example)
    expect(store.getState()).toMatchObject({ phase: 'advancing', done })
    next()
    expect(asked().smooth.from).toMatchObject({
      name: displayName,
      notes: example,
      home,
    })
  })

  it('starts over after a break, when the hand has left the keys', () => {
    const { store, asked, play, next, begin } = setup()
    begin()
    play(asked().example)
    next()
    play(asked().example)
    next()
    expect(asked().smooth.from).not.toBeNull()
    store.getState().pause()
    store.getState().start()
    expect(asked().smooth.from).toBeNull()
    expect(store.getState().done).toBe(1)
  })

  it('never asks for the chord under the hand, over a long session', () => {
    const { store, asked, play, next, begin } = setup([0, 1, 2])
    store.getState().setSessionLength({ unit: 'prompts', value: null })
    begin()
    for (let i = 0; i < 60; i++) {
      const { displayName } = asked()
      play(asked().example)
      next()
      expect(asked().displayName).not.toBe(displayName)
    }
  })
})

describe('what it may deal', () => {
  it('is what is passed, and it says when that is too little', () => {
    const { store, asked, play, next, begin } = setup([0, 4, 7])
    begin()
    const dealt = new Set<number>()
    for (let i = 0; i < 20; i++) {
      dealt.add(asked().chord.root)
      play(asked().example)
      next()
    }
    expect([...dealt].sort()).toEqual([0, 4, 7])
    expect(store.getState().chordPassStatus()).toHaveLength(12)
  })

  it.each(['lh', 'both'] as const)(
    'is each passed chord once, of no hand, with the chord hand on %s',
    (chordHand) => {
      const { store, storage, asked, play, next, begin } = setup(
        [0, 4, 7],
        false,
        { chordHand },
      )
      begin()
      expect(store.getState().prompt).not.toMatchObject({
        hand: expect.anything(),
      })
      for (let i = 0; i < 20; i++) {
        play(asked().example)
        next()
      }
      expect(Object.keys(storage.state.comboStats).sort()).toEqual([
        '0:maj:any',
        'n:0:maj:any',
        'n:4:maj:any',
        'n:7:maj:any',
      ])
    },
  )

  it('is no mode of the Scales side', () => {
    const { store } = setup()
    store.getState().setMode('smooth')
    store.getState().setSide('scales')
    expect(store.getState().mode).toBe('free')
    store.getState().setMode('smooth')
    expect(store.getState().mode).toBe('free')
  })
})

describe('its results', () => {
  it('are kept apart from the grades, passes and days by name', () => {
    const { store, storage, asked, play, next, begin } = setup([0, 1, 2])
    const passed = JSON.stringify(storage.state.presetProgress)
    begin()
    for (let i = 0; i < 6; i++) {
      play(asked().example)
      next()
    }
    const { comboStats, dailyRecords, bestComboStreak } = storage.state
    expect(comboStats['0:maj:any']).toEqual(NAMED)
    const others = Object.keys(comboStats).filter((k) => k !== '0:maj:any')
    expect(others.every((key) => key.startsWith('n:'))).toBe(true)
    expect(JSON.stringify(storage.state.presetProgress)).toBe(passed)
    const [day] = Object.values(dailyRecords)
    expect(day).toMatchObject({ prompts: 0, smooth: { prompts: 5 } })
    expect(bestComboStreak).toBe(0)
    expect(store.getState().firstTryStreak).toBe(0)
  })

  it('say what each first answer was, and which changes to go over', () => {
    const { store, asked, play, lift, next, playFar, begin } = setup()
    begin()
    play(asked().example)
    next()
    // One farther off, one wrong chord, one farther off after a wrong one.
    playFar()
    const label = `${asked().smooth.from!.name} → ${asked().displayName}`
    play(asked().example)
    next()
    play([asked().example[0]! + 1])
    lift()
    playFar()
    play(asked().example)
    next()
    play(asked().example)
    store.getState().endSession()
    const report = store.getState().report!
    expect(report.promptsPlayed).toBe(3)
    expect(report.smooth).toEqual({ nearest: 1, farther: 1, wrong: 1 })
    expect(report.shaky).toHaveLength(2)
    expect(report.shaky).toContainEqual({ label, misses: 1 })
    expect(report.suggestion).toBeNull()
    expect(report.lifetime.prompts).toBe(3)
  })

  it('list a change by both its chords, once under whichever names', () => {
    // C, C♯, D and D♯ min, two of them asked by their flat names too.
    const { store, asked, play, next, playFar, begin } = setup(
      [0, 1, 2, 3],
      true,
    )
    store.getState().setPreset('minor-triads')
    store.getState().setSessionLength({ unit: 'prompts', value: null })
    begin()
    play(asked().example)
    next()
    const changes = new Map<string, number>()
    const names = new Set<string>()
    for (let i = 0; i < 24; i++) {
      const { chord, smooth, displayName } = asked()
      const change = `${smooth.from!.key} ${chord.root}`
      changes.set(change, (changes.get(change) ?? 0) + 1)
      names.add(displayName)
      playFar()
      play(asked().example)
      next()
    }
    store.getState().endSession()
    const { shaky } = store.getState().report!
    expect(changes.size).toBeGreaterThan(names.size)
    expect(shaky).toHaveLength(changes.size)
    expect(shaky.map(({ misses }) => misses).sort()).toEqual(
      [...changes.values()].sort(),
    )
  })

  it('give no Report when only the first chord was played', () => {
    const { store, asked, play, begin } = setup()
    begin()
    play(asked().example)
    store.getState().endSession()
    expect(store.getState().report).toBeNull()
  })
})
