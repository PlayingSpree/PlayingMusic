// Writes a parsed backup over this browser's saved state (DESIGN.md §4).

import {
  appStorage as pianoStorage,
  pieceFiles,
  piecesStorage,
  restoredState,
  withNewIds,
  type AppStorage as PianoStorage,
  type PersistedState as PianoState,
  type PiecesStorage,
} from '../piano/storage'
import {
  appStorage as melodiesStorage,
  type AppStorage as MelodiesStorage,
  type PersistedState as MelodiesState,
} from '../melodies/storage'
import { appStore, goalMinutesNow } from '../shared/appStore'
import type { FileStore } from '../shared/fileStore'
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

// All of it or none: when a write fails (storage full), the ones before it go
// back. The pieces' files are saved first, beside the ones already here, and only
// once the rest has landed do the old ones go. Returns whether it landed; the
// caller then reloads the page, since the stores took their copies at startup.
export async function restoreBackup(
  backup: AppBackup,
  piano: PianoStorage = pianoStorage,
  melodies: MelodiesStorage = melodiesStorage,
  setGoal: (minutes: number) => void = appStore.getState().setGoalMinutes,
  goalNow: number = goalMinutesNow(),
  setVolume: (volume: number) => void = appStore.getState().setNoteVolume,
  pieces: PiecesStorage = piecesStorage,
  files: FileStore = pieceFiles,
): Promise<boolean> {
  const incoming = backup.pieces && withNewIds(backup.pieces)
  // A browser that keeps no files can still take a backup that has none.
  if (incoming !== null && incoming.files.size > 0) {
    try {
      await files.put(incoming.files)
    } catch {
      return false
    }
  }
  const pianoBefore = piano.state
  const melodiesBefore = melodies.state
  const piecesBefore = pieces.state
  const goal = restoredGoal(backup, goalNow, {
    piano: pianoBefore,
    melodies: melodiesBefore,
  })
  const writes: { land: () => boolean; undo: () => boolean }[] = []
  if (backup.piano !== null) {
    const { routine, ...rest } = restoredState(backup.piano, pianoBefore)
    const { goal } = routine
    // The routine's piece by the id it now has.
    const restored =
      goal?.kind === 'piece' && incoming !== null
        ? {
            ...rest,
            routine: {
              ...routine,
              goal: { ...goal, id: incoming.renamed(goal.id) },
            },
          }
        : { ...rest, routine }
    writes.push({
      land: () => piano.replace(restored),
      undo: () => piano.replace(pianoBefore),
    })
  }
  if (backup.melodies !== null) {
    const restored = backup.melodies
    writes.push({
      land: () => melodies.replace(restored),
      undo: () => melodies.replace(melodiesBefore),
    })
  }
  if (incoming !== null) {
    const restored = {
      ...incoming.state,
      // Like the MIDI device: the keyboard is this machine's.
      keyboard: piecesBefore.keyboard ?? incoming.state.keyboard,
    }
    writes.push({
      land: () => pieces.replace(restored),
      undo: () => pieces.replace(piecesBefore),
    })
  }
  if (!writeAll(writes.map(({ land }) => land))) {
    writeAll(writes.map(({ undo }) => undo))
    if (incoming !== null) await discard(files, [...incoming.files.keys()])
    return false
  }
  if (goal !== goalNow) setGoal(goal)
  if (backup.noteVolume !== null) setVolume(backup.noteVolume)
  if (incoming !== null) {
    await discard(
      files,
      piecesBefore.pieces.map(({ id }) => id),
    )
  }
  return true
}

// Whether all of them landed. Near a full storage one may only fit once another
// has made room, so those that didn't are tried again after the rest: what fits
// all together, as what was there before does, always lands.
function writeAll(writes: readonly (() => boolean)[]): boolean {
  return writes.filter((write) => !write()).every((write) => write())
}

// Files nothing points to any more. Left behind they cost space, nothing else.
async function discard(files: FileStore, ids: readonly string[]) {
  try {
    await files.remove(ids)
  } catch {
    // Nothing to be done about it.
  }
}
