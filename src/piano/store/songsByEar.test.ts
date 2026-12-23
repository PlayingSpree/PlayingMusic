// Songs by ear through the store (PIANO.md §6.7): a session from the gate to the
// Report, what it saves, and all it must leave alone.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_PRACTICE_SETTINGS,
  EAR_SETTLE_MS,
  emptySongsByEar,
  FIND_BASS_HOLD_MS,
  playedSong,
  type FindState,
} from '../practice'
import {
  AppStorage,
  PersistedBestStreak,
  PersistedComboStats,
  PersistedDailyActivity,
  PersistedPresetProgress,
  PersistedSongsByEar,
} from '../storage'
import { fakeBrowser } from '../../shared/testing'
import { createPracticeStore } from './practiceStore'

const ADVANCE = DEFAULT_PRACTICE_SETTINGS.autoAdvanceMs
const STALL = DEFAULT_PRACTICE_SETTINGS.judgmentDelayMs

function seededRng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function setup() {
  const storage = new AppStorage(fakeBrowser().open())
  const store = createPracticeStore({
    stats: new PersistedComboStats(storage),
    activity: new PersistedDailyActivity(storage),
    bestStreak: new PersistedBestStreak(storage),
    progress: new PersistedPresetProgress(storage),
    songsByEar: new PersistedSongsByEar(storage),
    settings: () => DEFAULT_PRACTICE_SETTINGS,
    rng: seededRng(3),
    memory: { load: () => null, save: () => {} },
  })
  const get = () => store.getState()
  const find = (): FindState => {
    const state = get().find
    if (state === null) throw new Error('no song')
    return state
  }
  const hold = (notes: readonly number[]) => get().onHeldChange(new Set(notes))
  const lift = () => hold([])
  const begin = () => {
    get().setMode('songsByEar')
    get().start()
    get().ready()
  }
  // The chord looked for, right; a wrong one first when asked.
  const answer = (miss = false) => {
    const { song, at } = find()
    vi.advanceTimersByTime(playedSong(song, true).lengthMs)
    if (miss) {
      hold([61, 62, 63, 64])
      vi.advanceTimersByTime(STALL)
      lift()
    }
    hold(song.chords[at]?.notes ?? [])
    vi.advanceTimersByTime(EAR_SETTLE_MS)
    lift()
    vi.advanceTimersByTime(ADVANCE)
  }
  const playSong = (misses = 0) => {
    const { song } = find()
    song.chords.forEach((_, i) => answer(i < misses))
    vi.advanceTimersByTime(playedSong(song, false).lengthMs)
    return song
  }
  return { storage, store, get, find, hold, lift, begin, answer, playSong }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a session of songs by ear', () => {
  it('waits for the player, and starts once that key is up', () => {
    const { get, hold, lift, find } = setup()
    get().setMode('songsByEar')
    get().start()
    expect(get()).toMatchObject({ awaitingReady: true, find: null })
    expect(get().findSound).toBeNull()
    hold([60])
    expect(find().phase).toBe('lifting')
    expect(get().findSound).toBeNull()
    lift()
    expect(find().phase).toBe('listening')
    expect(get().findSound).not.toBeNull()
    expect(get().prompt).toBeNull()
  })

  it('runs whole songs to its length, then reports by numeral', () => {
    const { get, begin, playSong } = setup()
    get().setSessionLength({ unit: 'prompts', value: 10 })
    begin()
    const songs = [playSong(1), playSong(), playSong()]
    // Ten falls inside the third song, which is played out.
    expect(get().find).toBeNull()
    const { report } = get()
    expect(report?.promptsPlayed).toBe(12)
    expect(report?.accuracy).toBeCloseTo(11 / 12)
    expect(report?.avgTimeMs).toBeNull()
    expect(report?.grade).not.toBeNull()
    expect(report?.songsByEar?.found).toBe(3)
    const heard = report?.songsByEar?.heard ?? []
    expect(heard.reduce((sum, h) => sum + h.total, 0)).toBe(12)
    expect(heard.map((h) => h.numeral)).toEqual(['I', 'IV', 'V'])
    // Two songs to a key, up a fifth.
    expect(songs.map((s) => s.key)).toEqual([0, 0, 7])
  })

  it('keeps apart from everything by name', () => {
    const { storage, get, begin, playSong } = setup()
    const before = storage.state
    begin()
    playSong(1)
    get().endSession()
    const after = storage.state
    expect(after.comboStats).toEqual({})
    expect(after.presetProgress).toEqual(before.presetProgress)
    expect(after.bestComboStreak).toBe(0)
    expect(get().firstTryStreak).toBe(0)
    const [day] = Object.values(after.dailyRecords)
    expect(day).toMatchObject({
      prompts: 0,
      songsByEar: { prompts: 4, firstTrySuccesses: 3, timedPrompts: 0 },
    })
    expect(day?.ear).toBeUndefined()
    // The minutes are the day's like any others.
    expect(day?.activeMinutes).toBeGreaterThan(0)
  })

  it('compares with earlier days of songs by ear alone', () => {
    const { storage, get, begin, playSong } = setup()
    const counts = (prompts: number, firstTrySuccesses: number) => ({
      prompts,
      firstTrySuccesses,
      timedPrompts: 0,
      timeToCorrectMs: 0,
    })
    storage.update((state) => ({
      ...state,
      dailyRecords: {
        '2020-01-01': {
          date: '2020-01-01',
          activeMinutes: 5,
          ...counts(10, 0),
          songsByEar: counts(8, 4),
        },
      },
    }))
    begin()
    playSong()
    get().endSession()
    expect(get().report?.baseline.accuracy).toBe(0.5)
    expect(get().report?.lifetime.prompts).toBe(12)
  })

  it('grows by itself and says so, and starts there the next day', () => {
    const { storage, get, begin, playSong } = setup()
    get().setSessionLength({ unit: 'prompts', value: null })
    begin()
    for (let i = 0; i < 4; i++) playSong()
    expect(get().songsByEar.step).toBe(0)
    playSong()
    expect(get().songsByEar).toMatchObject({ step: 1, recent: [] })
    get().endSession()
    expect(get().report?.songsByEar?.opened).toEqual(['vi'])
    expect(storage.state.songsByEar).toEqual(get().songsByEar)
  })

  it('goes on after the sheet or an unplug with the same song', () => {
    const { get, begin, answer, find } = setup()
    begin()
    answer()
    const { song } = find()
    get().pause()
    expect(get()).toMatchObject({ find: null, findSound: null })
    get().start()
    expect(get().awaitingReady).toBe(true)
    get().ready()
    expect(find()).toMatchObject({ song, at: 1, phase: 'listening' })
    // Started over from the sheet, it is another session and another song.
    get().pause()
    get().discardSession()
    get().start()
    get().ready()
    expect(find().at).toBe(0)
    expect(get().done).toBe(0)
  })

  it('leaves keys played into the sheet over it alone', () => {
    const { storage, get, begin, find, hold, lift } = setup()
    begin()
    const { song } = find()
    vi.advanceTimersByTime(playedSong(song, true).lengthMs)
    get().pause()
    hold(song.chords[0]?.notes ?? [])
    vi.advanceTimersByTime(EAR_SETTLE_MS)
    lift()
    hold([61])
    lift()
    vi.advanceTimersByTime(60_000)
    expect(get()).toMatchObject({ find: null, findSound: null, done: 0 })
    expect(storage.state.songsByEar.heard).toEqual({})
    get().start()
    expect(get().awaitingReady).toBe(true)
  })

  it('goes silent at End, with no report when nothing was found', () => {
    const { get, begin } = setup()
    begin()
    get().endSession()
    expect(get()).toMatchObject({ find: null, findSound: null, report: null })
    vi.advanceTimersByTime(60_000)
    expect(get().findSound).toBeNull()
  })

  it('shows only the bass on the keys until the answer is shown', () => {
    const { get, begin, find, hold, lift } = setup()
    begin()
    vi.advanceTimersByTime(playedSong(find().song, true).lengthMs)
    expect(get().hint).toBeNull()
    const [chord] = find().song.chords
    if (chord === undefined) throw new Error('no chord')
    hold([chord.bass])
    vi.advanceTimersByTime(FIND_BASS_HOLD_MS)
    expect(get().hint).toEqual({ kind: 'reveal', notes: [chord.bass] })
    for (let i = 0; i < 2; i++) {
      lift()
      hold([61, 62, 63, 64])
      vi.advanceTimersByTime(STALL)
    }
    expect(get().hint).toEqual({ kind: 'reveal', notes: chord.notes })
  })
})

describe('the step', () => {
  it('can be picked by hand, and is saved', () => {
    const { storage, get } = setup()
    get().setSongStep(4)
    expect(storage.state.songsByEar).toEqual({ ...emptySongsByEar(), step: 4 })
    expect(get().songsByEar.step).toBe(4)
  })

  it('has nothing to do with the preset, nor with the Scales side', () => {
    const { get, begin, find } = setup()
    begin()
    const { song } = find()
    get().setPreset('seventh-chords')
    expect(find().song).toBe(song)
    get().endSession()
    get().setSide('scales')
    expect(get().mode).toBe('free')
    get().setMode('songsByEar')
    expect(get().mode).toBe('free')
  })
})
