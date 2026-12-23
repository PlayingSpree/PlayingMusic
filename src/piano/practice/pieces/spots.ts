// What the player has to play of a piece, one spot after another (PIANO.md
// §6.9), in the order of the page. Pure.

import { playsStaff, type Hands } from './choices'
import { onKeyboard, type KeyRange } from './keyboards'
import type { WrittenNote } from './written'

export interface PieceSpot {
  bar: number
  at: number // in whole notes, as a note's
  notes: readonly WrittenNote[] // the player's
  // The app's, from this spot up to the next: beyond the keyboard, or the hand
  // left out.
  app: readonly WrittenNote[]
  // Keys that are no mistake here though nobody has to play them: grace notes,
  // what a trill touches, and what the hand left out has here.
  free: ReadonlySet<number>
  // Wider than a hand, or marked to be rolled: its keys can't all be down at
  // once.
  rolled: boolean
}

// The widest one hand takes at once here: an octave.
const HAND_SPAN = 12
// Notes this close, in whole notes, start together: thirds don't add up evenly.
const SAME = 1e-6
// A trill's keys: a whole tone to either side.
const TRILL_KEYS = [-2, -1, 0, 1, 2]

type Theirs = (note: WrittenNote) => boolean

// Whether a note is the player's to play.
const theirs =
  (range: KeyRange, hands: Hands): Theirs =>
  ({ kind, midi, staff }) =>
    kind === 'note' && playsStaff(hands, staff) && onKeyboard(midi, range)

// Everything that sounds and isn't. The grace notes of the player's own hand are
// theirs to play or leave.
function theApps(
  notes: readonly WrittenNote[],
  mine: Theirs,
  hands: Hands,
): WrittenNote[] {
  return notes.filter(
    (note) =>
      !mine(note) &&
      (note.kind === 'note' ||
        (note.kind === 'grace' && !playsStaff(hands, note.staff))),
  )
}

export function pieceSpots(
  notes: readonly WrittenNote[],
  range: KeyRange,
  hands: Hands = 'both',
): PieceSpot[] {
  const mine = theirs(range, hands)
  const main = [...notes.filter(mine), ...theApps(notes, mine, hands)].toSorted(
    (a, b) => a.at - b.at,
  )
  const moments: WrittenNote[][] = []
  for (const note of main) {
    const last = moments.at(-1)
    if (last?.[0] !== undefined && note.at - last[0].at < SAME) last.push(note)
    else moments.push([note])
  }

  const spots: { notes: WrittenNote[]; app: WrittenNote[] }[] = []
  for (const moment of moments) {
    const played = moment.filter(mine)
    const rest = moment.filter((note) => !mine(note))
    if (played.length > 0) spots.push({ notes: played, app: rest })
    // Nothing here to wait for, so it comes along with the spot before. Ahead
    // of the first there is none: see leadIn.
    else spots.at(-1)?.app.push(...rest)
  }

  const starts = spots.map((spot) => spot.notes[0]?.at ?? 0)
  const free = freeKeys(notes, starts, hands)
  return spots.map((spot, i) => ({
    bar: spot.notes[0]?.bar ?? 0,
    at: starts[i] ?? 0,
    ...spot,
    free: free[i] ?? new Set(),
    rolled: isRolled(spot.notes),
  }))
}

// Everything the app plays, in time.
export const appPart = (
  notes: readonly WrittenNote[],
  range: KeyRange,
  hands: Hands,
): WrittenNote[] => theApps(notes, theirs(range, hands), hands)

// What the app plays before the player's first note.
export function leadIn(
  notes: readonly WrittenNote[],
  range: KeyRange,
  hands: Hands,
): WrittenNote[] {
  const mine = theirs(range, hands)
  const first = Math.min(...notes.filter(mine).map(({ at }) => at))
  // Nothing to play at all is no reason for a concert.
  if (first === Infinity) return []
  return theApps(notes, mine, hands).filter(({ at }) => at < first - SAME)
}

function isRolled(notes: readonly WrittenNote[]): boolean {
  if (notes.some(({ rolled }) => rolled)) return true
  return [...new Set(notes.map(({ staff }) => staff))].some((staff) => {
    const keys = notes.filter((n) => n.staff === staff).map((n) => n.midi)
    return Math.max(...keys) - Math.min(...keys) > HAND_SPAN
  })
}

function freeKeys(
  notes: readonly WrittenNote[],
  starts: readonly number[],
  hands: Hands,
): Set<number>[] {
  const free = starts.map(() => new Set<number>())
  // The first spot at or after a time; past the last one, their number.
  const spotFrom = (at: number) => {
    const index = starts.findIndex((start) => start > at - SAME)
    return index < 0 ? starts.length : index
  }
  const allow = (from: number, to: number, keys: readonly number[]) => {
    for (const set of free.slice(from, to + 1)) {
      for (const key of keys) set.add(key)
    }
  }
  for (const { kind, ornament, midi, at, length, staff } of notes) {
    if (!playsStaff(hands, staff)) {
      // Right notes, only not asked for: while they sound, and a moment late.
      const next = starts.findIndex((start) => start > at + SAME)
      const spot = Math.max(0, (next < 0 ? starts.length : next) - 1)
      allow(spot, spot + 1, [midi])
    } else if (kind === 'grace') {
      // With its note, or just behind it, when the band has already moved on.
      const spot = spotFrom(at)
      allow(spot, spot + 1, [midi])
    } else if (kind === 'note' && ornament !== null) {
      const keys =
        ornament === 'trill' ? TRILL_KEYS.map((by) => midi + by) : [midi]
      // Until the spot it runs into, and one more: a trill into its own upper
      // note finishes that spot by itself, a turn early.
      allow(spotFrom(at), spotFrom(at + length) + 1, keys)
    }
  }
  return free
}

export const spotKeys = ({ notes }: PieceSpot): number[] => [
  ...new Set(notes.map(({ midi }) => midi)),
]

// The written note a stray key is read against: the nearest of the spot's.
export function nearestWritten(
  midi: number,
  { notes }: PieceSpot,
): WrittenNote | null {
  return notes.reduce<WrittenNote | null>(
    (best, note) =>
      best === null || Math.abs(note.midi - midi) < Math.abs(best.midi - midi)
        ? note
        : best,
    null,
  )
}
