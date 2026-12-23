// Chords by hand through the store (PIANO.md §3.3): what is dealt, where it is
// recorded, and that saves from before hands lose and claim nothing.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  builtInPresets,
  builtInScalePresets,
  DEFAULT_PRACTICE_SETTINGS,
  type ChordHandPick,
  type ChordPrompt,
} from '../practice'
import {
  AppStorage,
  exportBackupJson,
  parseBackup,
  PersistedBestStreak,
  PersistedComboStats,
  PersistedDailyActivity,
  PersistedPresetProgress,
  STATE_STORAGE_KEY,
} from '../storage'
import { fakeBrowser } from '../../shared/testing'
import { PLAYINGCHORD_KEY } from '../../shared/appState'
import { createPracticeStore } from './practiceStore'

const ADVANCE = DEFAULT_PRACTICE_SETTINGS.autoAdvanceMs

const clean = (attempts: number) => ({
  attempts,
  firstTrySuccesses: attempts,
  recentOutcomes: Array<string>(10).fill('first-try'),
  timeToCorrectMs: Array<number>(20).fill(1500),
})

const DAY = {
  date: '2026-10-01',
  activeMinutes: 12,
  prompts: 40,
  firstTrySuccesses: 31,
  timedPrompts: 40,
  timeToCorrectMs: 80_000,
}

const COMBOS = {
  '0:maj:any': clean(412),
  '1:maj:any': clean(388),
  '2:maj:any': clean(97),
  '0:maj:first-inversion': clean(25),
  's:0:major:up-1:lh': clean(60),
}

const PROGRESS = {
  'major-triads': {
    unlockedCount: 6,
    masteredIndices: [0, 1, 2],
    setAsideIndices: [1],
  },
}

// What PlayingChord 10.x left behind: its own goal in the settings, and none
// of the fields this app added.
const PLAYINGCHORD = {
  version: 2,
  settings: {
    dailyGoalMinutes: 10,
    allowOctaveDoubling: true,
    strictExtraNotes: true,
    judgmentDelayMs: 650,
    autoAdvanceMs: 800,
    scaleHand: 'lh',
    scaleFingeringShown: true,
  },
  lastMidiDevice: null,
  presetSelection: { presetId: 'major-triads', diatonicKey: 0 },
  comboStats: COMBOS,
  dailyRecords: { '2026-10-01': DAY },
  customVoicingRules: [],
  customPresets: [],
  presetProgress: PROGRESS,
  bestComboStreak: 44,
  side: 'chords',
  scalePresetId: null,
  bestScaleComboStreak: 3,
}

function setup(
  hand: ChordHandPick,
  storage = new AppStorage(
    fakeBrowser({
      [STATE_STORAGE_KEY]: JSON.stringify(PLAYINGCHORD),
    }).open(),
  ),
) {
  let settings = {
    ...DEFAULT_PRACTICE_SETTINGS,
    songProgression: null as string | null,
    chordHand: hand,
  }
  const store = createPracticeStore({
    presets: (key) => [...builtInPresets(key), ...builtInScalePresets()],
    stats: new PersistedComboStats(storage),
    activity: new PersistedDailyActivity(storage),
    bestStreak: new PersistedBestStreak(storage),
    progress: new PersistedPresetProgress(storage),
    settings: () => settings,
    memory: { load: () => ({ presetId: 'major-triads' }), save: () => {} },
  })
  const pick = (chordHand: ChordHandPick) => {
    settings = { ...settings, chordHand }
    store.getState().refreshHand('chords')
  }
  const prompt = (): ChordPrompt => {
    const { prompt: shown } = store.getState()
    if (shown?.kind !== 'chord') throw new Error('Expected a chord prompt')
    return shown
  }
  const begin = (mode: 'free' | 'daily' | 'learn' | 'song' | 'ear') => {
    store.getState().setMode(mode)
    store.getState().start()
    store.getState().ready()
  }
  const answer = () => {
    const shown = prompt()
    store.getState().onHeldChange(new Set(shown.example))
    store.getState().onHeldChange(new Set())
    vi.advanceTimersByTime(ADVANCE)
    return shown
  }
  return { storage, store, pick, prompt, begin, answer }
}

// What was recorded since the saved state above.
const added = (storage: AppStorage) =>
  Object.keys(storage.state.comboStats).filter((key) => !(key in COMBOS))

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a save from before chord hands', () => {
  it('names no hand, and keeps every record as it was', () => {
    const old = JSON.stringify(PLAYINGCHORD)
    const browser = fakeBrowser({ [PLAYINGCHORD_KEY]: old })
    const { state } = new AppStorage(browser.open())
    expect(state.settings.chordHand).toBe('any')
    expect(state.settings.scaleHand).toBe('lh')
    expect(state.comboStats).toEqual(COMBOS)
    expect(state.presetProgress).toEqual(PROGRESS)
    expect(state.dailyRecords).toEqual({ '2026-10-01': DAY })
    expect(browser.data.get(PLAYINGCHORD_KEY)).toBe(old)
  })

  it('reads PlayingChord’s first format and its backup file the same way', () => {
    const { presetProgress: _p, bestComboStreak: _b, ...rest } = PLAYINGCHORD
    const v1 = { ...rest, version: 1 }
    const browser = fakeBrowser({ [PLAYINGCHORD_KEY]: JSON.stringify(v1) })
    expect(new AppStorage(browser.open()).state.comboStats).toEqual(COMBOS)
    for (const state of [PLAYINGCHORD, v1]) {
      const file = parseBackup(
        JSON.stringify({ kind: 'playingchord-backup', state }),
      )
      if (!file.ok) throw new Error(file.error)
      expect(file.state.comboStats).toEqual(COMBOS)
      expect(file.state.settings.chordHand).toBe('any')
    }
  })

  it('goes on practicing on the same records while no hand is picked', () => {
    const { storage, prompt, begin, answer } = setup('any')
    begin('free')
    expect(prompt()).not.toHaveProperty('hand')
    const { root } = answer().chord
    const key = `${root}:maj:any`
    const before = COMBOS[key as keyof typeof COMBOS]?.attempts ?? 0
    expect(storage.state.comboStats[key]?.attempts).toBe(before + 1)
    expect(added(storage).filter((k) => /^[rl]h:/.test(k))).toEqual([])
  })
})

describe('a hand picked for chords', () => {
  it('asks for it, and records beside the old results', () => {
    const { storage, prompt, begin, answer } = setup('lh')
    begin('free')
    expect(prompt().hand).toBe('lh')
    const { chord } = answer()
    expect(added(storage)).toEqual([`lh:${chord.root}:maj:any`])
    expect(storage.state.comboStats).toMatchObject(COMBOS)
    // Still a chord prompt of the day.
    const today = Object.values(storage.state.dailyRecords).at(-1)!
    expect(today.prompts).toBe(1)
  })

  it('takes nothing back that was passed, open or set aside', () => {
    const { storage, store, pick } = setup('any')
    const before = store.getState().chordPassStatus()
    pick('lh')
    const after = store.getState().chordPassStatus()
    expect(after.map(({ grade: _g, ...rest }) => rest)).toEqual(
      before.map(({ grade: _g, ...rest }) => rest),
    )
    // Its letters are the left hand's, which hasn't played.
    expect(before[0]?.grade).toBe('A')
    expect(after[0]?.grade).toBeNull()
    pick('any')
    expect(store.getState().chordPassStatus()).toEqual(before)
    expect(storage.state.presetProgress).toEqual(PROGRESS)
  })

  it('asks each hand in turn on Both', () => {
    const { store, begin, answer } = setup('both')
    store.getState().setSessionLength({ unit: 'prompts', value: null })
    begin('free')
    const asked = new Set<string | undefined>()
    for (let i = 0; i < 30; i++) asked.add(answer().hand)
    expect(asked).toEqual(new Set(['rh', 'lh']))
  })

  it('changes a live prompt over, like the scale hand', () => {
    const { prompt, begin, pick } = setup('rh')
    begin('free')
    expect(prompt().hand).toBe('rh')
    pick('lh')
    expect(prompt().hand).toBe('lh')
  })

  it('starts the learn set over on the hand picked midway', () => {
    const { store, begin, answer, pick } = setup('rh')
    begin('learn')
    const rehearsed = () => store.getState().learnProgress.rehearsed
    for (let i = 0; i < 30 && rehearsed() === 0; i++) answer()
    expect(rehearsed()).toBe(1)
    pick('lh')
    expect(rehearsed()).toBe(0)
    pick('rh')
    expect(rehearsed()).toBe(1)
  })

  it('holds in Daily and Learn, and is not asked for in Song or Ear', () => {
    const handIn = (mode: 'daily' | 'learn' | 'song' | 'ear') => {
      const s = setup('lh')
      s.store.getState().setPreset('major-minor-triads')
      s.storage.update((state) => ({
        ...state,
        presetProgress: {
          ...state.presetProgress,
          'major-minor-triads': {
            unlockedCount: 6,
            masteredIndices: [0, 1, 2, 3],
            setAsideIndices: [],
          },
        },
      }))
      s.store.getState().adoptSaved()
      s.begin(mode)
      return s.prompt().hand
    }
    expect(handIn('daily')).toBe('lh')
    expect(handIn('learn')).toBe('lh')
    expect(handIn('song')).toBeUndefined()
    expect(handIn('ear')).toBeUndefined()
  })

  it('leaves a Song bar on the chord’s record without a hand', () => {
    const { storage, store, begin } = setup('lh')
    begin('song')
    vi.advanceTimersByTime(20_000)
    expect(store.getState().done).toBeGreaterThan(0)
    expect(added(storage).filter((k) => /^[rl]h:/.test(k))).toEqual([])
  })

  it('goes into a backup and comes back whole', () => {
    const { storage, begin, answer } = setup('both')
    begin('free')
    answer()
    storage.update((state) => ({
      ...state,
      settings: { ...state.settings, chordHand: 'both' },
    }))
    const file = parseBackup(exportBackupJson(storage.state, new Date()))
    expect(file.ok && file.state).toEqual(storage.state)
    expect(added(storage)).toHaveLength(1)
  })
})
