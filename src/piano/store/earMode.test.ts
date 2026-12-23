// Ear through the store (PIANO.md §6.7): what it deals, where its results
// land, and all it must leave alone.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  builtInPresets,
  builtInScalePresets,
  DEFAULT_PRACTICE_SETTINGS,
  EAR_BASS_MS,
  EAR_PREVIEW_LEAD_MS,
  EAR_PREVIEW_STEP_MS,
  EAR_SETTLE_MS,
  isEarPrompt,
  type ChordPreset,
  type EarPrompt,
  type EarSound,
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

// Deterministic LCG, so a failure reproduces.
function seededRng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

// C dom7, and A min7 over the same C.
const INVERTED: ChordPreset = {
  id: 'inverted',
  name: 'Inverted',
  pool: {
    kind: 'explicit',
    chords: [
      { root: 0, typeId: 'dom7' },
      { root: 9, typeId: 'min7' },
    ],
  },
  voicingIds: ['any', 'first-inversion'],
}

// Seventh chords with C maj7, C min7 and C7 passed.
function setup(passed: number[] = [0, 1, 2], rng = seededRng(1)) {
  const storage = new AppStorage(fakeBrowser().open())
  const progress = new PersistedPresetProgress(storage)
  progress.set('seventh-chords', {
    unlockedCount: 6,
    masteredIndices: passed,
    setAsideIndices: [],
  })
  const store = createPracticeStore({
    presets: (key) => [
      ...builtInPresets(key),
      INVERTED,
      ...builtInScalePresets(),
    ],
    stats: new PersistedComboStats(storage),
    activity: new PersistedDailyActivity(storage),
    bestStreak: new PersistedBestStreak(storage),
    progress,
    settings: () => DEFAULT_PRACTICE_SETTINGS,
    rng,
    memory: { load: () => ({ presetId: 'seventh-chords' }), save: () => {} },
  })
  const sounds: (EarSound | null)[] = []
  store.subscribe((state, prev) => {
    if (state.earSound !== prev.earSound) sounds.push(state.earSound)
  })
  const ear = (): EarPrompt => {
    const { prompt } = store.getState()
    if (prompt === null || !isEarPrompt(prompt)) throw new Error('not by ear')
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
  // The dealt chord, right, `ms` after it sounded.
  const answer = (ms = 1_000) => {
    vi.advanceTimersByTime(EAR_BASS_MS + ms)
    play(ear().example)
    vi.advanceTimersByTime(EAR_SETTLE_MS)
    lift()
  }
  const next = () => vi.advanceTimersByTime(ADVANCE)
  const begin = () => {
    store.getState().setMode('ear')
    store.getState().start()
    store.getState().ready()
  }
  return { storage, store, sounds, ear, play, lift, answer, next, begin }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('dealing by ear', () => {
  it('waits for the player, then plays a passed chord it does not name', () => {
    const { store, sounds, ear } = setup()
    store.getState().setMode('ear')
    store.getState().start()
    expect(store.getState().awaitingReady).toBe(true)
    expect(sounds).toEqual([])
    store.getState().ready()
    expect(ear().ear.bass.pc).toBe(0)
    expect(sounds).toEqual([{ notes: ear().example, bassFirst: true }])
    expect(store.getState().upcoming).toEqual([])
  })

  it('deals only passed chords, and the same one twice running at times', () => {
    const { store, ear, answer, next, begin } = setup([0, 1])
    begin()
    store.getState().setSessionLength({ unit: 'prompts', value: null })
    const dealt: string[] = []
    for (let i = 0; i < 60; i++) {
      dealt.push(ear().chord.type.id)
      answer()
      next()
    }
    expect(new Set(dealt)).toEqual(new Set(['maj7', 'min7']))
    expect(dealt.some((id, i) => id === dealt[i - 1])).toBe(true)
  })

  it('brings chords missed by ear back more often', () => {
    const rng = seededRng(7)
    const count: Record<string, number> = { maj7: 0, min7: 0, dom7: 0 }
    // The first prompt of many sessions: answers within one would change the
    // very record the weights read.
    for (let i = 0; i < 300; i++) {
      const { storage, ear, begin } = setup([0, 1, 2], rng)
      const stats = new PersistedComboStats(storage)
      for (let n = 0; n < 10; n++) {
        stats.record('e:0:min7:any', 'missed', 9_000)
        stats.record('e:0:maj7:any', 'first-try', 1_000)
        stats.record('e:0:dom7:any', 'first-try', 1_000)
        // By name it is the other way round, and has no say.
        stats.record('0:maj7:any', 'missed', 9_000)
      }
      begin()
      const id = ear().chord.type.id
      count[id] = (count[id] ?? 0) + 1
    }
    expect(count.min7).toBeGreaterThan(count.maj7! * 2)
    expect(count.min7).toBeGreaterThan(count.dom7! * 2)
  })

  it('is off the Scales side', () => {
    const { store } = setup()
    store.getState().setMode('ear')
    store.getState().setSide('scales')
    expect(store.getState().mode).toBe('free')
    store.getState().setMode('ear')
    expect(store.getState().mode).toBe('free')
  })

  it('goes quiet when paused, and starts over with a new chord', () => {
    const { store, sounds, begin } = setup()
    begin()
    store.getState().pause()
    expect(sounds.at(-1)).toBeNull()
    const heard = sounds.length
    vi.advanceTimersByTime(60_000)
    expect(sounds).toHaveLength(heard)
    store.getState().start()
    store.getState().ready()
    expect(sounds.at(-1)).toMatchObject({ bassFirst: true })
  })
})

describe('Ear’s ready gate (§7.3)', () => {
  const wait = () => {
    const all = setup()
    all.store.getState().setMode('ear')
    all.store.getState().start()
    vi.advanceTimersByTime(EAR_PREVIEW_LEAD_MS)
    return all
  }

  it('plays each chord type once, by name, and then goes quiet', () => {
    const { store, sounds } = wait()
    const { samples } = store.getState().earPreview!
    expect(samples.map(({ name }) => name)).toEqual([
      'C maj7',
      'C min7',
      'C dom7',
    ])
    expect(store.getState().earPreview?.playing).toBe(0)
    vi.advanceTimersByTime(EAR_PREVIEW_STEP_MS)
    expect(store.getState().earPreview?.playing).toBe(1)
    vi.advanceTimersByTime(60_000)
    expect(sounds).toEqual(
      samples.map(({ notes }) => ({ notes, bassFirst: false })),
    )
    expect(store.getState()).toMatchObject({
      awaitingReady: true,
      earPreview: { samples, playing: null },
    })
  })

  it('stops at any note, and the first chord waits for its key', () => {
    const { store, sounds, ear, play, lift } = wait()
    play([60])
    expect(store.getState()).toMatchObject({
      awaitingReady: false,
      earPreview: null,
    })
    expect(sounds.at(-1)).toBeNull()
    vi.advanceTimersByTime(EAR_PREVIEW_STEP_MS)
    expect(sounds).toHaveLength(2)
    lift()
    expect(sounds.at(-1)).toEqual({ notes: ear().example, bassFirst: true })
  })

  it('stops as the Stage is left, and plays again on the way back', () => {
    const { store, sounds } = wait()
    store.getState().pause()
    vi.advanceTimersByTime(60_000)
    expect(sounds).toHaveLength(2)
    expect(sounds.at(-1)).toBeNull()
    store.getState().start()
    vi.advanceTimersByTime(EAR_PREVIEW_LEAD_MS)
    expect(sounds).toHaveLength(3)
    store.getState().endSession()
    vi.advanceTimersByTime(60_000)
    expect(sounds).toHaveLength(4)
    expect(sounds.at(-1)).toBeNull()
  })

  it('has nothing to play in the other modes', () => {
    const { store, sounds } = setup()
    store.getState().start()
    vi.advanceTimersByTime(60_000)
    expect(store.getState()).toMatchObject({
      awaitingReady: true,
      earPreview: null,
    })
    expect(sounds).toEqual([])
  })
})

describe('an ear session’s results', () => {
  it('are kept apart from the grades, passes and unlocks by name', () => {
    const { store, storage, ear, answer, next, begin } = setup()
    const before = storage.state
    begin()
    const keys = new Set<string>()
    for (let i = 0; i < 12; i++) {
      keys.add(`e:0:${ear().chord.type.id}:any`)
      answer()
      next()
    }
    const after = storage.state
    expect(new Set(Object.keys(after.comboStats))).toEqual(keys)
    expect(after.presetProgress).toEqual(before.presetProgress)
    expect(store.getState().progress).toMatchObject({ unlocked: 6, passed: 3 })
    expect(store.getState().chordPassStatus()[0]?.grade).toBeNull()
    const [day] = Object.values(after.dailyRecords)
    expect(day).toMatchObject({ prompts: 0, ear: { prompts: 12 } })
  })

  it('leave the first-try streak and its best alone', () => {
    const { store, storage, answer, next, begin, play, lift } = setup()
    begin()
    for (let i = 0; i < 4; i++) {
      answer()
      expect(store.getState().firstTryStreak).toBe(0)
      next()
    }
    play([48, 49, 50, 51])
    vi.advanceTimersByTime(STALL)
    lift()
    expect(storage.state.bestComboStreak).toBe(0)
  })

  it('count towards the daily goal', () => {
    const { store, storage, answer, next, begin } = setup()
    begin()
    for (let i = 0; i < 6; i++) {
      answer(2_000)
      next()
    }
    store.getState().endSession()
    const [day] = Object.values(storage.state.dailyRecords)
    expect(day?.activeMinutes).toBeGreaterThan(0)
    expect(store.getState().goal.todayMinutes).toBe(day?.activeMinutes)
  })

  it('grade on doubled time, up to a 20 s ceiling', () => {
    const { store, storage, ear, answer, next, begin } = setup()
    begin()
    const key = `e:0:${ear().chord.type.id}:any`
    answer(1_900)
    expect(store.getState().pace).toMatchObject({ slow: false, fast: true })
    next()
    vi.advanceTimersByTime(45_000)
    answer()
    expect(store.getState().pace).toMatchObject({
      timeToCorrectMs: 20_000,
      capped: true,
      slow: true,
    })
    expect(storage.state.comboStats[key]).toBeDefined()
  })

  it('end in a Report against earlier ear days alone', () => {
    const { store, storage, answer, next, begin, play, lift } = setup()
    const counts = {
      prompts: 10,
      firstTrySuccesses: 10,
      timedPrompts: 10,
      timeToCorrectMs: 10_000,
    }
    storage.update((state) => ({
      ...state,
      dailyRecords: {
        '2020-01-01': {
          date: '2020-01-01',
          activeMinutes: 5,
          ...counts,
          ear: { ...counts, firstTrySuccesses: 5, timeToCorrectMs: 30_000 },
        },
      },
    }))
    begin()
    play([48, 49, 50, 51])
    vi.advanceTimersByTime(STALL)
    lift()
    answer()
    next()
    answer()
    next()
    store.getState().endSession()
    const report = store.getState().report!
    expect(report).toMatchObject({
      mode: 'ear',
      promptsPlayed: 2,
      accuracy: 0.5,
      baseline: { accuracy: 0.5, avgTimeMs: 3_000 },
      lifetime: { prompts: 12 },
      passedLabels: [],
      suggestion: null,
      unlocked: null,
    })
    expect(report.grade).not.toBeNull()
    expect(report.shaky).toHaveLength(1)
  })

  it('name what was heard and what was mixed up, for the Report alone', () => {
    const { store, storage, ear, play, lift, answer, next, begin } = setup()
    const wrongFor = { maj7: 'dom7', min7: 'dom7', dom7: 'min7' } as const
    const shape = { min7: [48, 51, 55, 58], dom7: [48, 52, 55, 58] }
    const total: Record<string, number> = {}
    const first: Record<string, number> = {}
    begin()
    let mixed = 0
    for (let i = 0; i < 12; i++) {
      const id = ear().chord.type.id as keyof typeof wrongFor
      const miss = id !== 'maj7'
      if (miss) {
        mixed++
        play(shape[wrongFor[id]])
        vi.advanceTimersByTime(STALL)
        lift()
      }
      total[id] = (total[id] ?? 0) + 1
      first[id] = (first[id] ?? 0) + (miss ? 0 : 1)
      answer()
      next()
    }
    store.getState().endSession()
    const { heard, mixedUp } = store.getState().report!.ear!
    expect(heard).toEqual(
      ['maj7', 'min7', 'dom7'].map((typeId) => ({
        kind: { typeId, inversion: 0 },
        firstTry: first[typeId],
        total: total[typeId],
      })),
    )
    expect(mixedUp).toEqual([
      {
        a: { typeId: 'min7', inversion: 0 },
        b: { typeId: 'dom7', inversion: 0 },
        count: mixed,
      },
    ])
    expect(JSON.stringify(storage.state)).not.toMatch(/mixedUp|inversion/)
    // The next session starts with none.
    store.getState().dismissReport()
    begin()
    answer()
    next()
    store.getState().endSession()
    expect(store.getState().report!.ear!.mixedUp).toEqual([])
  })

  it('name a chord with two names as the session does', () => {
    const { store, storage, play, lift, ear, next, answer } = setup()
    new PersistedPresetProgress(storage).set('inverted', {
      unlockedCount: 2,
      masteredIndices: [0, 1],
      setAsideIndices: [],
    })
    store.getState().setPreset('inverted')
    store.getState().setMode('ear')
    store.getState().start()
    store.getState().ready()
    // Until C dom7 is the hidden one.
    while (ear().chord.type.id !== 'dom7') {
      answer()
      next()
    }
    play([48, 52, 55, 57]) // A min7 over C, or C maj6
    vi.advanceTimersByTime(STALL)
    lift()
    answer()
    store.getState().endSession()
    expect(store.getState().report!.ear!.mixedUp).toEqual([
      {
        a: { typeId: 'min7', inversion: 1 },
        b: { typeId: 'dom7', inversion: 0 },
        count: 1,
      },
    ])
  })

  it('are no part of a Report by name', () => {
    const { store, play } = setup()
    store.getState().start()
    store.getState().ready()
    play(store.getState().prompt!.example)
    store.getState().endSession()
    expect(store.getState().report).toMatchObject({ mode: 'free', ear: null })
  })
})
