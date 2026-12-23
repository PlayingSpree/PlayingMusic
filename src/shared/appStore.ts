// The shared goal and note volume, Home's open part, and everyone's practice
// days (DESIGN.md §2, §3). Each side registers where its days are, so either can read
// the total without importing the other.

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import {
  APP_STATE_KEY,
  loadAppState,
  sanitizeAppState,
  sanitizeGoalMinutes,
  sanitizeNoteVolume,
  type AppState,
  type Part,
} from './appState'
import { combineDays, type PracticeDays } from './days'
import { localStorageKV, type KeyValueStore } from './kv'
import { SavedState } from './savedState'

export interface AppStoreState {
  goalMinutes: number
  noteVolume: number
  part: Part | null
  setGoalMinutes(minutes: number): void
  setNoteVolume(volume: number): void
  setPart(part: Part): void
}

export function createAppStore(kv: KeyValueStore = localStorageKV) {
  // Saved at once, so the taken-over goal is settled on first launch, not
  // every one.
  const saved = new SavedState<AppState>(
    kv,
    APP_STATE_KEY,
    loadAppState(kv),
    sanitizeAppState,
  )
  const save = (patch: Partial<AppState>) =>
    saved.update((state) => ({ ...state, ...patch }))
  const store = createStore<AppStoreState>()((set) => ({
    goalMinutes: saved.state.goalMinutes,
    noteVolume: saved.state.noteVolume,
    part: saved.state.part,

    setGoalMinutes(minutes) {
      const goalMinutes = sanitizeGoalMinutes(minutes)
      if (goalMinutes === null) return
      save({ goalMinutes })
      set({ goalMinutes })
    },

    setNoteVolume(volume) {
      const noteVolume = sanitizeNoteVolume(volume)
      if (noteVolume === null) return
      save({ noteVolume })
      set({ noteVolume })
    },

    setPart(part) {
      save({ part })
      set({ part })
    },
  }))
  // The goal and volume are everyone's; which part is open stays each
  // window's own.
  saved.onAdopt(() => {
    const { goalMinutes, noteVolume } = saved.state
    store.setState({ goalMinutes, noteVolume })
  })
  return store
}

export const appStore = createAppStore()

export function useApp<T>(selector: (state: AppStoreState) => T): T {
  return useStore(appStore, selector)
}

export const goalMinutesNow = (): number => appStore.getState().goalMinutes
export const noteVolumeNow = (): number => appStore.getState().noteVolume

// Who records practice days: each side its own.
type Side = 'piano' | 'melodies'

const daySources = new Map<Side, () => PracticeDays>()

export function registerDays(side: Side, source: () => PracticeDays): void {
  daySources.set(side, source)
}

// Both sides' days added up. A snapshot: a session runs on one side at a
// time, so a screen that reads it on mount can't miss the other's minutes.
export function allDays(): PracticeDays {
  return combineDays(...[...daySources.values()].map((source) => source()))
}
