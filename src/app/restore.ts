// Writes a parsed backup over this browser's saved state (DESIGN.md §4).

import {
  appStorage as pianoStorage,
  restoredState,
  type AppStorage as PianoStorage,
} from '../piano/storage'
import {
  appStorage as melodiesStorage,
  type AppStorage as MelodiesStorage,
} from '../melodies/storage'
import { appStore } from '../shared/appStore'
import type { AppBackup } from './backup'

// All of it or none: when the second side's write fails (storage full), the
// first goes back. Returns whether it landed; the caller then reloads the
// page, since the stores took their copies at startup.
export function restoreBackup(
  backup: AppBackup,
  piano: PianoStorage = pianoStorage,
  melodies: MelodiesStorage = melodiesStorage,
  setGoal: (minutes: number) => void = appStore.getState().setGoalMinutes,
): boolean {
  const pianoBefore = piano.state
  const melodiesBefore = melodies.state
  const landed =
    (backup.piano === null ||
      piano.replace(restoredState(backup.piano, pianoBefore))) &&
    (backup.melodies === null || melodies.replace(backup.melodies))
  if (!landed) {
    if (backup.piano !== null) piano.replace(pianoBefore)
    if (backup.melodies !== null) melodies.replace(melodiesBefore)
    return false
  }
  if (backup.goalMinutes !== null) setGoal(backup.goalMinutes)
  return true
}
