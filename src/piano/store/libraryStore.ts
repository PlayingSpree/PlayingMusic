import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { isScalePreset, type Preset } from '../practice'
import type { OwnProgression, VoicingRule } from '../theory'
import {
  appStorage,
  exportLibraryJson,
  planImport,
  sanitizeCustomPresets,
  sanitizeCustomProgressions,
  sanitizeCustomVoicingRules,
  type ImportResult,
} from '../storage'

// The custom library (PIANO.md §4): user-built voicing rules and presets, and
// the player's own progressions (§6.5), persisted in the versioned schema. The practice store folds these into
// its preset list / rule lookup and re-resolves on every change here.

export interface LibraryMemory {
  load(): {
    rules: readonly VoicingRule[]
    presets: readonly Preset[]
    progressions: readonly OwnProgression[]
  }
  save(
    rules: readonly VoicingRule[],
    presets: readonly Preset[],
    progressions: readonly OwnProgression[],
  ): void
}

export const persistedLibraryMemory: LibraryMemory = {
  load: () => ({
    rules: appStorage.state.customVoicingRules,
    presets: appStorage.state.customPresets,
    progressions: appStorage.state.customProgressions,
  }),
  save: (rules, presets, progressions) =>
    appStorage.update((state) => ({
      ...state,
      customVoicingRules: [...rules],
      customPresets: [...presets],
      customProgressions: [...progressions],
    })),
}

export interface LibraryStoreState {
  customRules: readonly VoicingRule[]
  customPresets: readonly Preset[]
  customProgressions: readonly OwnProgression[]
  // Add or replace (by id). False when the item didn't survive
  // sanitizing — the editors validate first, so that's a bug guard.
  saveRule(rule: VoicingRule): boolean
  // `at` is where a deleted preset stood, to put it back there.
  savePreset(preset: Preset, at?: number): boolean
  saveProgression(progression: OwnProgression): boolean
  // False when the rule is still referenced by a custom preset: deletion is
  // blocked (§4 presets reference rules by id), edit the presets first.
  deleteRule(id: string): boolean
  deletePreset(id: string): void
  deleteProgression(id: string): void
  importJson(json: string): ImportResult
  exportJson(): string
  // Re-reads the saved library, after another window changed it. A no-op when
  // it didn't, so nothing re-resolves for an unrelated save.
  reload(): void
}

export function createLibraryStore(
  memory: LibraryMemory = persistedLibraryMemory,
) {
  return createStore<LibraryStoreState>()((set, get) => {
    const commit = (
      rules: readonly VoicingRule[],
      presets: readonly Preset[],
    ) => {
      memory.save(rules, presets, get().customProgressions)
      set({ customRules: rules, customPresets: presets })
    }

    const commitProgressions = (progressions: readonly OwnProgression[]) => {
      const { customRules, customPresets } = get()
      memory.save(customRules, customPresets, progressions)
      set({ customProgressions: progressions })
    }

    // Replace-or-append keyed by id, preserving list order for stable UI.
    const upsert = <T extends { id: string }>(
      list: readonly T[],
      item: T,
    ): T[] =>
      list.some((entry) => entry.id === item.id)
        ? list.map((entry) => (entry.id === item.id ? item : entry))
        : [...list, item]

    const initial = memory.load()
    return {
      customRules: initial.rules,
      customPresets: initial.presets,
      customProgressions: initial.progressions,

      saveRule(rule: VoicingRule): boolean {
        // Sanitizing keeps persisted data canonical (trimmed names, valid
        // bounds) no matter what the caller built.
        const [clean] = sanitizeCustomVoicingRules([rule])
        if (!clean) return false
        commit(upsert(get().customRules, clean), get().customPresets)
        return true
      },

      savePreset(preset: Preset, at?: number): boolean {
        const { customRules, customPresets } = get()
        const [clean] = sanitizeCustomPresets([preset], customRules)
        if (!clean) return false
        const isNew = customPresets.every((entry) => entry.id !== clean.id)
        commit(
          customRules,
          isNew && at !== undefined
            ? customPresets.toSpliced(at, 0, clean)
            : upsert(customPresets, clean),
        )
        return true
      },

      deleteRule(id: string): boolean {
        if (
          get().customPresets.some(
            (preset) =>
              !isScalePreset(preset) && preset.voicingIds.includes(id),
          )
        ) {
          return false
        }
        commit(
          get().customRules.filter((rule) => rule.id !== id),
          get().customPresets,
        )
        return true
      },

      deletePreset(id: string) {
        commit(
          get().customRules,
          get().customPresets.filter((preset) => preset.id !== id),
        )
      },

      saveProgression(progression: OwnProgression): boolean {
        const [clean] = sanitizeCustomProgressions([progression])
        if (!clean) return false
        commitProgressions(upsert(get().customProgressions, clean))
        return true
      },

      deleteProgression(id: string) {
        commitProgressions(
          get().customProgressions.filter((own) => own.id !== id),
        )
      },

      importJson(json: string): ImportResult {
        const result = planImport(json, get().customRules, get().customPresets)
        if (result.ok) {
          const { voicingRules, presets } = result.plan
          if (voicingRules.length > 0 || presets.length > 0) {
            commit(
              [...get().customRules, ...voicingRules],
              [...get().customPresets, ...presets],
            )
          }
        }
        return result
      },

      exportJson(): string {
        return exportLibraryJson(get().customRules, get().customPresets)
      },

      reload() {
        const { rules, presets, progressions } = memory.load()
        if (
          JSON.stringify(progressions) !==
          JSON.stringify(get().customProgressions)
        ) {
          set({ customProgressions: progressions })
        }
        const saved = JSON.stringify([rules, presets])
        const { customRules, customPresets } = get()
        if (saved === JSON.stringify([customRules, customPresets])) return
        set({ customRules: rules, customPresets: presets })
      },
    }
  })
}

export const libraryStore = createLibraryStore()

export function useLibrary<T>(selector: (state: LibraryStoreState) => T): T {
  return useStore(libraryStore, selector)
}
