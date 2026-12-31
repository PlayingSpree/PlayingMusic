import { pieceFiles } from '../storage'
import {
  MAX_FILE_BYTES,
  readScoreFile,
  wrongKind,
  type WrittenPiece,
} from '../practice/pieces'
import { loadEngraver } from './loadPiece'

export type PieceRead =
  | { ok: true; bytes: Uint8Array<ArrayBuffer>; written: WrittenPiece }
  | { ok: false; error: string }

// A file on its way to being a piece (PIANO.md §6.9), or why it can't be one.
export async function readPiece(file: File): Promise<PieceRead> {
  const refuse = (error: string): PieceRead => ({ ok: false, error })
  const kind = wrongKind(file.name)
  if (kind !== null) return refuse(kind)
  if (file.size > MAX_FILE_BYTES) {
    return refuse(`“${file.name}” is too big for a score.`)
  }
  const unreadable = `“${file.name}” isn’t a MusicXML score this app can read.`
  let bytes
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    return refuse(`“${file.name}” can’t be opened.`)
  }
  const content = readScoreFile(bytes)
  if (content === null) return refuse(unreadable)
  let engraver
  try {
    engraver = await loadEngraver()
  } catch {
    return refuse(
      'The score reader didn’t load. Reload the page and try again.',
    )
  }
  try {
    const written = await engraver.inspectScore(content)
    return written.notes.some(({ kind }) => kind === 'note')
      ? { ok: true, bytes, written }
      : refuse(`“${file.name}” has no notes in it.`)
  } catch {
    return refuse(unreadable)
  }
}

// What a piece already here has on its page, or null when that can't be told any
// more.
export async function readSavedPiece(id: string): Promise<WrittenPiece | null> {
  try {
    const bytes = await pieceFiles.get(id)
    const content = bytes && readScoreFile(bytes)
    if (!content) return null
    return await (await loadEngraver()).inspectScore(content)
  } catch {
    return null
  }
}
