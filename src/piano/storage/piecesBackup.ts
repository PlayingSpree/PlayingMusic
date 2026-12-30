// The pieces' part of a backup file (DESIGN.md §4): what is saved about them,
// and each file as base64. Pure.

import { readScoreFile } from '../practice/pieces/file'
import type { FileStore } from '../../shared/fileStore'
import {
  newPieceId,
  PIECES_VERSION,
  sanitizePieces,
  type PiecesState,
} from './pieces'

export interface PiecesBackup {
  state: PiecesState
  files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>
}

export async function exportPieces(
  state: PiecesState,
  files: FileStore,
): Promise<unknown> {
  const saved = await Promise.all(
    state.pieces.map(async ({ id }) => [id, await files.get(id)] as const),
  )
  return {
    ...state,
    files: Object.fromEntries(
      saved.flatMap(([id, bytes]) =>
        // One the browser has lost: the rest of the backup is still worth having.
        bytes === null ? [] : [[id, toBase64(bytes)]],
      ),
    ),
  }
}

export function parsePieces(
  value: unknown,
): { ok: true; pieces: PiecesBackup } | { ok: false; error: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, error: 'The file is damaged.' }
  }
  const { version, files: raw } = value as {
    version?: unknown
    files?: unknown
  }
  if (typeof version !== 'number' || version > PIECES_VERSION) {
    return {
      ok: false,
      error: 'The file was exported by a newer app version.',
    }
  }
  const state = sanitizePieces(value)
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const { id, name } of state.pieces) {
    const text = (raw as Record<string, unknown> | undefined | null)?.[id]
    if (text === undefined) continue
    const bytes = typeof text === 'string' ? fromBase64(text) : null
    if (bytes === null || readScoreFile(bytes) === null) {
      return { ok: false, error: `“${name}” is damaged.` }
    }
    files.set(id, bytes)
  }
  return { ok: true, pieces: { state, files } }
}

// The same pieces under ids of their own, so a restore can save their files
// beside the ones here and take those away only once all of it has landed.
export function withNewIds(
  { state, files }: PiecesBackup,
  newId: () => string = newPieceId,
): PiecesBackup & { renamed: (id: string) => string } {
  const ids = new Map(state.pieces.map(({ id }) => [id, newId()]))
  const renamed = (id: string) => ids.get(id) ?? id
  return {
    renamed,
    state: {
      ...state,
      pieces: state.pieces.map((piece) => ({
        ...piece,
        id: renamed(piece.id),
      })),
    },
    files: new Map([...files].map(([id, bytes]) => [renamed(id), bytes])),
  }
}

// In steps, since a call takes only so many arguments.
const CHUNK = 0x8000

function toBase64(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    text += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(text)
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
  } catch {
    return null
  }
}
