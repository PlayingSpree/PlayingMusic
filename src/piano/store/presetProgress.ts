// What the Presets page does to a preset's progress (PIANO.md §7.7), for any
// preset and not only the active one, each step with its way back.

import {
  expandPreset,
  passedTakenOut,
  unlockOrderOf,
  type Pool,
  type Preset,
  type PresetProgressRecord,
} from '../practice'
import type { PitchClass, VoicingLibrary } from '../theory'
import { appStorage } from '../storage'
import { practiceStore, resolveAppPool } from './practiceStore'
import { settingsStore } from './settingsStore'

export interface ProgressChange {
  presetId: string
  before: PresetProgressRecord | null // null: it had no progress yet
  after: string // how it then stood
}

const savedRecord = (presetId: string): PresetProgressRecord | null =>
  appStorage.state.presetProgress[presetId] ?? null

// With the chords its marks are places among, which another window can move.
const standing = (presetId: string): string =>
  JSON.stringify([
    savedRecord(presetId),
    resolveAppPool(presetId, 0).chordOrder,
  ])

const changeOf = (
  presetId: string,
  before: PresetProgressRecord | null,
): ProgressChange => ({
  presetId,
  before,
  after: standing(presetId),
})

// Moves a preset's progress. Null when the move changes nothing.
export function moveProgress(
  presetId: string,
  diatonicKey: PitchClass,
  move: (pool: Pool) => Pool,
): { change: ProgressChange; opened: string[] } | null {
  const from = resolveAppPool(presetId, diatonicKey)
  const pool = move(from)
  if (pool === from) return null
  const before = savedRecord(presetId)
  practiceStore.getState().saveProgress(pool.progressRecord, presetId)
  return {
    change: changeOf(presetId, before),
    opened: pool.openedSince(from).map((key) => pool.label(key)),
  }
}

export function resetProgress(presetId: string): ProgressChange {
  const before = savedRecord(presetId)
  practiceStore.getState().resetPresetProgress(presetId)
  return changeOf(presetId, before)
}

// False when the preset has moved on since, in another window, so that going back
// would lose what was practiced there or mark other chords.
export function undoProgress({
  presetId,
  before,
  after,
}: ProgressChange): boolean {
  if (standing(presetId) !== after) return false
  const store = practiceStore.getState()
  if (before === null) store.resetPresetProgress(presetId)
  else store.saveProgress(before, presetId)
  return true
}

// The passed chords that saving this over the preset it edits would take out, in
// these voicings: each loses its pass with it (§5.1).
export function passedTakenOutBy(
  edited: Preset,
  voicings: VoicingLibrary,
): string[] {
  const before = resolveAppPool(edited.id, 0)
  // Nothing in it could be played, so another preset's pool stands in.
  if (before.presetId !== edited.id) return []
  // In a key it is the degree that counts, so another key loses none.
  if (
    before.preset.pool.kind === 'diatonic' &&
    edited.pool.kind === 'diatonic'
  ) {
    return []
  }
  const { unlockByFifths } = settingsStore.getState().settings
  const { combos } = expandPreset(edited, voicings)
  return passedTakenOut(before, unlockOrderOf(edited, combos, unlockByFifths))
}
