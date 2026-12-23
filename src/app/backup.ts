// The one backup file (DESIGN.md §4): the goal, the note volume and both sides, each in the
// file format its own app already wrote, so a file from either separate app
// reads the same way and restores that side alone. The pieces and their files are a
// part of their own (since version 2). Pure TS — download, upload
// and the reload after a restore live in the UI.

import {
  exportBackupJson,
  exportPieces,
  parseBackup,
  parsePieces,
  BACKUP_KIND,
  type PersistedState as PianoState,
  type PiecesBackup,
  type PiecesState,
} from '../piano/storage'
import {
  EXPORT_KIND,
  exportStateJson,
  parseStateImport,
  type PersistedState as MelodiesState,
} from '../melodies/storage'
import {
  previousGoal,
  previousNoteVolume,
  sanitizeGoalMinutes,
  sanitizeNoteVolume,
  type PreviousGoal,
} from '../shared/appState'
import type { FileStore } from '../shared/fileStore'

export const APP_BACKUP_KIND = 'playingmusic-backup'
// 2 added the pieces: an app from before them must refuse the file rather than
// drop them without a word.
export const APP_BACKUP_VERSION = 2

// `complete` is false when the browser won't hand the pieces over. The file then
// holds everything else, and restoring it leaves the pieces alone: progress must
// not go without a backup for their sake.
export async function exportAppBackup(
  { goalMinutes, noteVolume }: { goalMinutes: number; noteVolume: number },
  piano: PianoState,
  melodies: MelodiesState,
  pieces: PiecesState,
  files: FileStore,
  now: Date,
): Promise<{ json: string; complete: boolean }> {
  const saved = await exportPieces(pieces, files).catch(() => undefined)
  const json = JSON.stringify(
    {
      kind: APP_BACKUP_KIND,
      version: APP_BACKUP_VERSION,
      exportedAt: now.toISOString(),
      goalMinutes,
      noteVolume,
      piano: JSON.parse(exportBackupJson(piano, now)) as unknown,
      melodies: JSON.parse(exportStateJson(melodies)) as unknown,
      pieces: saved,
    },
    null,
    2,
  )
  return { json, complete: saved !== undefined }
}

// What a file holds. A null side, goal, volume or set of pieces isn't in it, and
// stays as it is.
export interface AppBackup {
  exportedAt: string | null
  goalMinutes: number | null
  // A Melodies backup from before 1.3.0 keeps it in that side's settings.
  noteVolume: number | null
  // The goal of the separate app a file is from. Not simply restored: the
  // other side's days count towards the goal too (restore.ts).
  previousGoal: PreviousGoal | null
  piano: PianoState | null
  melodies: MelodiesState | null
  pieces: PiecesBackup | null
}

export type AppBackupResult =
  { ok: true; backup: AppBackup } | { ok: false; error: string }

export function parseAppBackup(json: string): AppBackupResult {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return { ok: false, error: 'Not valid JSON.' }
  }
  const file =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : {}
  const exportedAt =
    typeof file.exportedAt === 'string' ? file.exportedAt : null

  switch (file.kind) {
    case BACKUP_KIND: {
      const piano = parseBackup(json)
      if (!piano.ok) return piano
      return {
        ok: true,
        backup: {
          exportedAt,
          goalMinutes: null,
          noteVolume: null,
          previousGoal: previousGoal(file.state, 'dailyGoalMinutes'),
          piano: piano.state,
          melodies: null,
          pieces: null,
        },
      }
    }
    case EXPORT_KIND: {
      const melodies = parseStateImport(json)
      if (!melodies.ok) return melodies
      return {
        ok: true,
        backup: {
          exportedAt,
          goalMinutes: null,
          noteVolume: previousNoteVolume(file),
          previousGoal: previousGoal(file, 'goalMinutes'),
          piano: null,
          melodies: melodies.state,
          pieces: null,
        },
      }
    }
    case APP_BACKUP_KIND: {
      if (file.version !== 1 && file.version !== APP_BACKUP_VERSION) {
        return {
          ok: false,
          error: 'The file was exported by a newer app version.',
        }
      }
      // Both sides or nothing: half a file is a damaged one.
      const piano = parseBackup(JSON.stringify(file.piano ?? null))
      if (!piano.ok) return { ok: false, error: `Piano: ${piano.error}` }
      const melodies = parseStateImport(JSON.stringify(file.melodies ?? null))
      if (!melodies.ok) {
        return { ok: false, error: `Melodies: ${melodies.error}` }
      }
      const pieces = file.pieces === undefined ? null : parsePieces(file.pieces)
      if (pieces !== null && !pieces.ok) {
        return { ok: false, error: `Pieces: ${pieces.error}` }
      }
      return {
        ok: true,
        backup: {
          exportedAt,
          goalMinutes: sanitizeGoalMinutes(file.goalMinutes),
          noteVolume:
            sanitizeNoteVolume(file.noteVolume) ??
            previousNoteVolume(file.melodies),
          previousGoal: null,
          piano: piano.state,
          melodies: melodies.state,
          pieces: pieces?.pieces ?? null,
        },
      }
    }
    default:
      return {
        ok: false,
        error:
          'Not a backup from PlayingMusic, PlayingChord or PlayingMelodies.',
      }
  }
}
