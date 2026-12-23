// The player's pieces (PIANO.md §6.9, §8): their names, what was picked for
// each, and the keyboard's size. A key of its own with its own version, beside
// the piano side's; the files themselves are in a FileStore under each piece's
// id. Pure.

import { KEYBOARD_SIZES, type KeyboardSize } from '../practice/pieces/keyboards'
import { parseJson, type KeyValueStore } from '../../shared/kv'
import { SavedState } from '../../shared/savedState'

export const PIECES_STORAGE_KEY = 'playingmusic:pieces'
export const PIECES_VERSION = 1

export interface Piece {
  id: string
  name: string // its file's, without the extension
  bars: number
  parts: number // how many instruments it is for
  part: number | null // the piano's, once picked; not asked of a lone one
  openedAt: number // ms since the epoch: the last one is on top
}

export interface PiecesState {
  version: typeof PIECES_VERSION
  keyboard: KeyboardSize | null // null until a piece needs to know
  pieces: readonly Piece[]
}

export function emptyPieces(): PiecesState {
  return { version: PIECES_VERSION, keyboard: null, pieces: [] }
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

function sanitizePiece(value: unknown): Piece | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, name, bars, parts, part, openedAt } = value as Partial<
    Record<keyof Piece, unknown>
  >
  if (typeof id !== 'string' || id === '') return null
  if (typeof name !== 'string' || name === '') return null
  const count = isCount(parts) && parts > 0 ? parts : 1
  return {
    id,
    name,
    bars: isCount(bars) ? bars : 0,
    parts: count,
    part: isCount(part) && part < count ? part : null,
    openedAt: isCount(openedAt) ? openedAt : 0,
  }
}

export function sanitizePieces(value: unknown): PiecesState {
  if (typeof value !== 'object' || value === null) return emptyPieces()
  const { keyboard, pieces } = value as Partial<
    Record<keyof PiecesState, unknown>
  >
  const seen = new Set<string>()
  return {
    version: PIECES_VERSION,
    keyboard: KEYBOARD_SIZES.find((size) => size === keyboard) ?? null,
    pieces: (Array.isArray(pieces) ? pieces : [])
      .map(sanitizePiece)
      .filter((piece): piece is Piece => {
        if (piece === null || seen.has(piece.id)) return false
        seen.add(piece.id)
        return true
      }),
  }
}

export class PiecesStorage extends SavedState<PiecesState> {
  constructor(kv: KeyValueStore) {
    super(
      kv,
      PIECES_STORAGE_KEY,
      sanitizePieces(parseJson(kv.get(PIECES_STORAGE_KEY))),
      sanitizePieces,
    )
  }
}

// The last played first.
export function piecesInOrder({ pieces }: PiecesState): readonly Piece[] {
  return pieces.toSorted((a, b) => b.openedAt - a.openedAt)
}

// Two files are the same piece when they are called the same.
export function pieceNamed(
  { pieces }: PiecesState,
  name: string,
): Piece | null {
  const same = (text: string) => text.normalize().toLowerCase()
  return pieces.find((piece) => same(piece.name) === same(name)) ?? null
}

// A new file for a piece already here: what was picked for it stays as long as
// it still means the same, which the number of bars tells.
export function replacedPiece(
  piece: Piece,
  found: Pick<Piece, 'bars' | 'parts'>,
): Piece {
  const same = piece.bars === found.bars && piece.parts === found.parts
  return { ...piece, ...found, part: same ? piece.part : null }
}

export function newPieceId(now = Date.now(), random = Math.random()): string {
  return `${now.toString(36)}-${random.toString(36).slice(2, 10)}`
}
