// The player's pieces (PIANO.md §6.9, §8): their names, what was picked for
// each, and the keyboard's size. A key of its own with its own version, beside
// the piano side's; the files themselves are in a FileStore under each piece's
// id. Pure.

import {
  HANDS,
  isSpeed,
  NEW_PIECE,
  PACES,
  type BarRange,
  type Choices,
} from '../practice/pieces/choices'
import {
  FINGERS,
  tidyPlaces,
  type FingerNumber,
  type Place,
} from '../practice/pieces/fingers'
import { KEYBOARD_SIZES, type KeyboardSize } from '../practice/pieces/keyboards'
import { CLEAN_PASSES, type BarMark } from '../practice/pieces/marks'
import type { TroubleNote } from '../practice/pieces/trouble'
import { parseJson, type KeyValueStore } from '../../shared/kv'
import { SavedState } from '../../shared/savedState'

export const PIECES_STORAGE_KEY = 'playingmusic:pieces'
// Moves, as the piano side's SCHEMA_VERSION does, whenever a field is added
// (schema.ts says why). 2 is 1 as 1.25.0 left it: the choices, their pace,
// speed and options, and the bar marks came within 1, so a window from before
// them saved the pieces back without them. sanitizePieces reads a 1 as it is.
// 3 adds straightOn, off in an older save. 4 adds where in its bars a loop starts
// and ends, which an older one leaves out for whole bars. 5 adds the finger numbers,
// of which an older one has none. 6 adds the notes in trouble, and whether they are
// shown: none, and off, in an older one.
export const PIECES_VERSION = 6

export interface Piece {
  id: string
  name: string // its file's, without the extension
  bars: number
  parts: number // how many instruments it is for
  part: number | null // the piano's, once picked; not asked of a lone one
  openedAt: number // ms since the epoch: the last one is on top
  choices?: Choices // NEW_PIECE until something is picked
  marks?: readonly BarMark[] // of the bars played so far
  fingers?: readonly FingerNumber[] // the player's own, beside the file's
  trouble?: readonly TroubleNote[] // the notes that have gone wrong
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

// Inside a bar. How long that is only the score says (practice/pieces/loop.ts).
const isPlace = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

function sanitizeChoices(value: unknown, bars: number): Choices | null {
  if (typeof value !== 'object' || value === null) return null
  const {
    hands,
    bars: loop,
    pace,
    speed,
    ...options
  } = value as Partial<Record<keyof Choices, unknown>>
  return {
    hands: HANDS.find((hand) => hand === hands) ?? NEW_PIECE.hands,
    bars: sanitizeRange(loop, bars),
    pace: PACES.find((each) => each === pace) ?? NEW_PIECE.pace,
    speed: isSpeed(speed) ? speed : NEW_PIECE.speed,
    trouble: options.trouble === true,
    repeats: options.repeats === true,
    climbs: options.climbs === true,
    straightOn: options.straightOn === true,
    earlyLate: options.earlyLate === true,
    stallWaits: options.stallWaits === true,
  }
}

function sanitizeRange(value: unknown, bars: number): BarRange | null {
  if (typeof value !== 'object' || value === null) return null
  const { from, to, ...cut } = value as Partial<Record<keyof BarRange, unknown>>
  if (!isCount(from) || !isCount(to) || from > to || to >= bars) return null
  const start = isPlace(cut.start) ? cut.start : undefined
  const end = isPlace(cut.end) ? cut.end : undefined
  const isEmpty = from === to && end !== undefined && end <= (start ?? 0)
  return {
    ...{ from, to },
    ...(!isEmpty && start !== undefined && { start }),
    ...(!isEmpty && end !== undefined && { end }),
  }
}

function sanitizeMarks(value: unknown, bars: number): BarMark[] {
  const marks = new Map<number, BarMark>()
  for (const item of Array.isArray(value) ? (value as unknown[]) : []) {
    if (typeof item !== 'object' || item === null) continue
    const { bar, slips, clean } = item as Partial<
      Record<keyof BarMark, unknown>
    >
    if (!isCount(bar) || bar >= bars || !isCount(slips)) continue
    marks.set(bar, {
      bar,
      slips,
      clean: isCount(clean) && clean < CLEAN_PASSES ? clean : 0,
    })
  }
  return [...marks.values()].toSorted((a, b) => a.bar - b.bar)
}

const isKey = (value: unknown): value is number =>
  isCount(value) && value <= 127

// What is saved about notes, each read by `read` but for which note it is.
function sanitizePlaces<T extends object>(
  value: unknown,
  bars: number,
  read: (item: Partial<Record<keyof T, unknown>>) => T | null,
): (Place & T)[] {
  const items = Array.isArray(value) ? (value as unknown[]) : []
  return tidyPlaces(
    items.flatMap((item) => {
      if (typeof item !== 'object' || item === null) return []
      const { bar, at, hand, midi } = item as Partial<
        Record<keyof Place, unknown>
      >
      const rest = read(item)
      if (!isCount(bar) || bar >= bars || !isKey(midi)) return []
      if (at !== 0 && !isPlace(at)) return []
      if (hand !== 'left' && hand !== 'right') return []
      return rest === null ? [] : [{ bar, at, hand, midi, ...rest }]
    }),
  )
}

const sanitizeFingers = (value: unknown, bars: number): FingerNumber[] =>
  sanitizePlaces<Pick<FingerNumber, 'finger'>>(value, bars, (item) => {
    const finger =
      item.finger === null ? null : FINGERS.find((f) => f === item.finger)
    return finger === undefined ? null : { finger }
  })

const sanitizeTrouble = (value: unknown, bars: number): TroubleNote[] =>
  sanitizePlaces<Pick<TroubleNote, 'slips' | 'clean'>>(
    value,
    bars,
    ({ slips, clean }) =>
      isCount(slips) && slips > 0
        ? { slips, clean: isCount(clean) && clean < CLEAN_PASSES ? clean : 0 }
        : null,
  )

function sanitizePiece(value: unknown): Piece | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, name, bars, parts, part, openedAt, ...rest } = value as Partial<
    Record<keyof Piece, unknown>
  >
  if (typeof id !== 'string' || id === '') return null
  if (typeof name !== 'string' || name === '') return null
  const count = isCount(parts) && parts > 0 ? parts : 1
  const length = isCount(bars) ? bars : 0
  const choices = sanitizeChoices(rest.choices, length)
  const marks = sanitizeMarks(rest.marks, length)
  const fingers = sanitizeFingers(rest.fingers, length)
  const trouble = sanitizeTrouble(rest.trouble, length)
  return {
    id,
    name,
    bars: length,
    parts: count,
    part: isCount(part) && part < count ? part : null,
    openedAt: isCount(openedAt) ? openedAt : 0,
    ...(choices && { choices }),
    ...(marks.length > 0 && { marks }),
    ...(fingers.length > 0 && { fingers }),
    ...(trouble.length > 0 && { trouble }),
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
// it still means the same, which the number of bars tells. What is saved about notes
// goes by those instead (practice/pieces/fingers.ts).
export function replacedPiece(
  piece: Piece,
  found: Pick<Piece, 'bars' | 'parts'>,
): Piece {
  const same = piece.bars === found.bars
  return {
    ...piece,
    ...found,
    part: same && piece.parts === found.parts ? piece.part : null,
    ...(!same && { choices: undefined, marks: undefined }),
  }
}

export function newPieceId(now = Date.now(), random = Math.random()): string {
  return `${now.toString(36)}-${random.toString(36).slice(2, 10)}`
}
