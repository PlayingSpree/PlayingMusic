// The shared goal, Home's open part, and everyone's practice days
// (DESIGN.md §3). Each side registers where its days are, so either can read
// the total without importing the other.

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import {
  APP_STATE_KEY,
  loadAppState,
  sanitizeGoalMinutes,
  type AppState,
  type Part,
} from './appState'
import { combineDays, type PracticeDays } from './days'
import { localStorageKV, type KeyValueStore } from './kv'

export interface AppStoreState {
  goalMinutes: number
  part: Part | null
  setGoalMinutes(minutes: number): void
  setPart(part: Part): void
}

export function createAppStore(kv: KeyValueStore = localStorageKV) {
  let current = loadAppState(kv)
  const save = (patch: Partial<AppState>) => {
    current = { ...current, ...patch }
    kv.set(APP_STATE_KEY, JSON.stringify(current))
  }
  save({}) // the taken-over goal is settled on first launch, not every one
  return createStore<AppStoreState>()((set) => ({
    goalMinutes: current.goalMinutes,
    part: current.part,

    setGoalMinutes(minutes) {
      const goalMinutes = sanitizeGoalMinutes(minutes)
      if (goalMinutes === null) return
      save({ goalMinutes })
      set({ goalMinutes })
    },

    setPart(part) {
      save({ part })
      set({ part })
    },
  }))
}

export const appStore = createAppStore()

export function useApp<T>(selector: (state: AppStoreState) => T): T {
  return useStore(appStore, selector)
}

export const goalMinutesNow = (): number => appStore.getState().goalMinutes

const daySources = new Map<Part, () => PracticeDays>()

export function registerDays(part: Part, source: () => PracticeDays): void {
  daySources.set(part, source)
}

// Both sides' days added up. A snapshot: a session runs on one side at a
// time, so a screen that reads it on mount can't miss the other's minutes.
export function allDays(): PracticeDays {
  return combineDays(...[...daySources.values()].map((source) => source()))
}
