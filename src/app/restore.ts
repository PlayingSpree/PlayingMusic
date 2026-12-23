// Writes a parsed backup over this browser's saved state (DESIGN.md §4).

import {
  appStorage as pianoStorage,
  restoredState,
  type AppStorage as PianoStorage,
  type PersistedState as PianoState,
} from '../piano/storage'
import {
  appStorage as melodiesStorage,
  type AppStorage as MelodiesStorage,
  type PersistedState as MelodiesState,
} from '../melodies/storage'
import { appStore, goalMinutesNow } from '../shared/appStore'
import type { AppBackup } from './backup'

// The goal a restore leaves. A separate app's file brings its own by the rule
// of the first launch (§4): the lower of the two where the other side was
// practiced, so neither streak gets shorter, else the file's — and no say for
// an app never practiced in.
export function restoredGoal(
  backup: AppBackup,
  goalNow: number,
  before: { piano: PianoState; melodies: MelodiesState },
): number {
  if (backup.goalMinutes !== null) return backup.goalMinutes
  const { previousGoal } = backup
  if (previousGoal === null || !previousGoal.practiced) return goalNow
  const other = backup.piano === null ? before.piano : before.melodies
  return Object.keys(other.dailyRecords).length > 0
    ? Math.min(goalNow, previousGoal.goal)
    : previousGoal.goal
}

// All of it or none: when the second side's write fails (storage full), the
// first goes back. Returns whether it landed; the caller then reloads the
// page, since the stores took their copies at startup.
export function restoreBackup(
  backup: AppBackup,
  piano: PianoStorage = pianoStorage,
  melodies: MelodiesStorage = melodiesStorage,
  setGoal: (minutes: number) => void = appStore.getState().setGoalMinutes,
  goalNow: number = goalMinutesNow(),
  setVolume: (volume: number) => void = appStore.getState().setNoteVolume,
): boolean {
  const pianoBefore = piano.state
  const melodiesBefore = melodies.state
  const goal = restoredGoal(backup, goalNow, {
    piano: pianoBefore,
    melodies: melodiesBefore,
  })
  const landed =
    (backup.piano === null ||
      piano.replace(restoredState(backup.piano, pianoBefore))) &&
    (backup.melodies === null || melodies.replace(backup.melodies))
  if (!landed) {
    if (backup.piano !== null) piano.replace(pianoBefore)
    if (backup.melodies !== null) melodies.replace(melodiesBefore)
    return false
  }
  if (goal !== goalNow) setGoal(goal)
  if (backup.noteVolume !== null) setVolume(backup.noteVolume)
  return true
}
