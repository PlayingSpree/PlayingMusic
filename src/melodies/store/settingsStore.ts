// App settings (MELODIES.md §7.5), persisted in the versioned schema (§8). The
// volumes are live: every change reaches the audio at once, mid-session too —
// the drone's from here, the notes' from the app's settings (DESIGN.md §2).

import { createStore, type StoreApi } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { sound as appSound, type Sound } from '../audio'
import { sanitizeSettings, type Settings } from '../practice'
import { appStorage, type AppStorage } from '../storage'
import { appStore, type AppStoreState } from '../../shared/appStore'

export interface SettingsStoreState {
  settings: Settings
  update(patch: Partial<Settings>): void
}

export interface SettingsStoreDeps {
  storage?: AppStorage
  sound?: Pick<Sound, 'setVolumes'>
  app?: Pick<StoreApi<AppStoreState>, 'getState' | 'subscribe'>
}

export function createSettingsStore({
  storage = appStorage,
  sound = appSound,
  app = appStore,
}: SettingsStoreDeps = {}) {
  const applyVolumes = (settings: Settings) =>
    sound.setVolumes({
      drone: settings.droneVolume,
      note: app.getState().noteVolume,
    })
  const initial = storage.state.settings // sanitized during load/migration
  applyVolumes(initial)

  const store = createStore<SettingsStoreState>()((set, get) => ({
    settings: initial,

    update(patch) {
      const settings = sanitizeSettings({ ...get().settings, ...patch })
      set({ settings })
      storage.update((state) => ({ ...state, settings }))
      applyVolumes(settings)
    },
  }))
  app.subscribe((next, prev) => {
    if (next.noteVolume !== prev.noteVolume) {
      applyVolumes(store.getState().settings)
    }
  })
  // Changed in another window (DESIGN.md §4).
  storage.onAdopt(() => {
    const { settings } = storage.state
    store.setState({ settings })
    applyVolumes(settings)
  })
  return store
}

export const settingsStore = createSettingsStore()

export function useSettings<T>(selector: (state: SettingsStoreState) => T): T {
  return useStore(settingsStore, selector)
}
