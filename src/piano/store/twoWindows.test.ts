import { describe, expect, it } from 'vitest'
import { parseBars } from '../theory'
import {
  AppStorage,
  PersistedBestStreak,
  PersistedComboStats,
  PersistedDailyActivity,
  PersistedPresetProgress,
} from '../storage'
import { fakeBrowser } from '../../shared/testing'
import { createLibraryStore } from './libraryStore'
import { createPracticeStore } from './practiceStore'
import { createSettingsStore } from './settingsStore'

// Two windows of the app open on the same saved data (DESIGN.md §4).
function openWindow(browser: ReturnType<typeof fakeBrowser>) {
  const storage = new AppStorage(browser.open())
  const settings = createSettingsStore({
    load: () => storage.state.settings,
    save: (next) => storage.update((s) => ({ ...s, settings: next })),
  })
  const library = createLibraryStore({
    load: () => ({
      rules: storage.state.customVoicingRules,
      presets: storage.state.customPresets,
      progressions: storage.state.customProgressions,
    }),
    save: (rules, presets, progressions) =>
      storage.update((s) => ({
        ...s,
        customVoicingRules: [...rules],
        customPresets: [...presets],
        customProgressions: [...progressions],
      })),
  })
  const practice = createPracticeStore({
    stats: new PersistedComboStats(storage),
    activity: new PersistedDailyActivity(storage),
    progress: new PersistedPresetProgress(storage),
    bestStreak: new PersistedBestStreak(storage),
    settings: () => settings.getState().settings,
    memory: { load: () => null, save: () => {} },
  })
  storage.onAdopt(() => {
    settings.getState().reload()
    library.getState().reload()
    practice.getState().adoptSaved()
  })
  return { storage, settings, library, practice }
}

describe('two windows on the piano side', () => {
  it('keep each other’s practice', () => {
    const browser = fakeBrowser()
    const one = openWindow(browser)
    const two = openWindow(browser)
    new PersistedDailyActivity(one.storage).addMinutes(7)
    new PersistedDailyActivity(two.storage).addMinutes(2)
    expect(new PersistedDailyActivity(one.storage).todayMinutes()).toBe(9)
    expect(two.practice.getState().goal.todayMinutes).toBe(7)
  })

  it('show unlock progress made in the other, without undoing it', () => {
    const browser = fakeBrowser()
    const one = openWindow(browser)
    const two = openWindow(browser)
    const { presetId } = one.practice.getState()
    const progress = new PersistedPresetProgress(two.storage)
    progress.set(presetId, {
      unlockedCount: 6,
      masteredIndices: [0, 1, 2],
      setAsideIndices: [],
    })
    expect(one.practice.getState().progress).toMatchObject({
      unlocked: 6,
      passed: 3,
    })
    expect(progress.get(presetId)?.masteredIndices).toEqual([0, 1, 2])
  })

  it('deal the hand picked in the other', () => {
    const browser = fakeBrowser()
    const one = openWindow(browser)
    const two = openWindow(browser)
    const { progress } = one.practice.getState()
    two.settings.getState().update({ chordHand: 'lh' })
    // A new snapshot, which is what Home re-reads its letters on.
    expect(one.practice.getState().progress).not.toBe(progress)
    one.practice.getState().start()
    one.practice.getState().ready()
    expect(one.practice.getState().prompt).toMatchObject({ hand: 'lh' })
  })

  it('leave a live prompt up when the other window saves', () => {
    const browser = fakeBrowser()
    const one = openWindow(browser)
    const two = openWindow(browser)
    one.practice.getState().start()
    one.practice.getState().ready()
    const { prompt, upcoming } = one.practice.getState()
    expect(prompt).not.toBeNull()
    new PersistedDailyActivity(two.storage).addMinutes(1)
    expect(one.practice.getState().prompt).toBe(prompt)
    expect(one.practice.getState().upcoming).toBe(upcoming)
  })

  it('keep each other’s settings and custom presets', () => {
    const browser = fakeBrowser()
    const one = openWindow(browser)
    const two = openWindow(browser)
    const preset = (id: string) => ({
      id,
      name: id,
      pool: {
        kind: 'product' as const,
        roots: [0, 5],
        chordTypes: ['maj7' as const],
      },
      voicingIds: ['any'],
    })
    one.library.getState().savePreset(preset('mine'))
    two.library.getState().savePreset(preset('yours'))
    expect(one.storage.state.customPresets.map((p) => p.id)).toEqual([
      'mine',
      'yours',
    ])
    one.library.getState().saveProgression({
      id: 'progression-abc123',
      name: 'Mine',
      mode: 'major',
      key: 0,
      bars: parseBars('I | IV'),
    })
    expect(
      two.library.getState().customProgressions.map((p) => p.name),
    ).toEqual(['Mine'])
    expect(two.storage.state.customPresets).toHaveLength(2)
    one.settings.getState().update({ judgmentDelayMs: 900 })
    two.settings.getState().update({ dailyCapMinutes: 5 })
    expect(one.storage.state.settings).toMatchObject({
      judgmentDelayMs: 900,
      dailyCapMinutes: 5,
    })
  })
})
