// The player's finger numbers (PIANO.md §6.9): which note has which, the order
// they are put in, and what is left of them once the file is replaced. A note is
// known by its bar, its place in it, its hand and its pitch, since a new export
// has nothing else in common with the old one. Pure.

import type { WrittenBar, WrittenNote, WrittenPiece } from './written'

export const FINGERS = [1, 2, 3, 4, 5] as const
export type Finger = (typeof FINGERS)[number]

export type OneHand = 'left' | 'right'

export interface FingerNumber {
  bar: number
  at: number // how far into the bar, in whole notes
  hand: OneHand
  midi: number
  finger: Finger | null // null hides the one the file has there
}

type Bars = readonly WrittenBar[]
type Numbers = readonly FingerNumber[]

// The top staff is the right hand's, as in playsStaff.
export const handOf = ({ staff }: WrittenNote): OneHand =>
  staff === 0 ? 'right' : 'left'

// Halves, thirds, fifths and sevenths of a note all come out whole, so a place
// worked out twice is the same one.
const TICKS = 1024 * 3 * 5 * 7

// What a note is known by.
export type Place = Omit<FingerNumber, 'finger'>

export const placeIn = (bars: Bars, note: WrittenNote): Place => ({
  bar: note.bar,
  at: Math.max(0, note.at - (bars[note.bar]?.at ?? 0)),
  hand: handOf(note),
  midi: note.midi,
})

const inBarKey = ({ at, hand, midi }: Place): string =>
  `${hand} ${Math.round(at * TICKS)} ${midi}`

export const fingerKey = (place: Place): string =>
  `${place.bar} ${inBarKey(place)}`

// Each one once, in order. Of two the last counts.
export function tidyPlaces<T extends Place>(places: readonly T[]): T[] {
  const byKey = new Map(places.map((each) => [fingerKey(each), each]))
  return [...byKey.values()].toSorted(inOrder)
}

const inOrder = (a: Place, b: Place) =>
  a.bar - b.bar ||
  a.at - b.at ||
  a.midi - b.midi ||
  a.hand.localeCompare(b.hand)

// The notes a number can be put at, each hand's in the order they are played and
// a chord's from the bottom. A key written in two voices is one of them, the
// voice the file has a number in if there is one.
export function fingerNotes(notes: readonly WrittenNote[]): WrittenNote[] {
  const byPlace = new Map<string, WrittenNote>()
  for (const note of notes) {
    if (note.kind !== 'note') continue
    const key = `${handOf(note)} ${Math.round(note.at * TICKS)} ${note.midi}`
    const other = byPlace.get(key)
    if (other === undefined || (!other.finger && note.finger)) {
      byPlace.set(key, note)
    }
  }
  return [...byPlace.values()].toSorted(
    (a, b) => a.at - b.at || a.midi - b.midi,
  )
}

const isSame = (a: WrittenNote, b: WrittenNote) =>
  handOf(a) === handOf(b) &&
  a.midi === b.midi &&
  Math.round(a.at * TICKS) === Math.round(b.at * TICKS)

// The one of `among` that stands for a note, if any does.
export const fingerNoteFor = (
  among: readonly WrittenNote[],
  note: WrittenNote,
): WrittenNote | null => among.find((each) => isSame(each, note)) ?? null

// The same hand's next or last one, null past either end.
export function besideNote(
  among: readonly WrittenNote[],
  note: WrittenNote,
  by: -1 | 1,
): WrittenNote | null {
  const own = among.filter((each) => handOf(each) === handOf(note))
  return own[own.findIndex((each) => isSame(each, note)) + by] ?? null
}

// Which of its hand's notes in the bar it is, a chord being one.
export function noteCount(
  among: readonly WrittenNote[],
  note: WrittenNote,
): number {
  const before = among.filter(
    (each) =>
      each.bar === note.bar &&
      handOf(each) === handOf(note) &&
      each.at < note.at,
  )
  const places = new Set(before.map(({ at }) => Math.round(at * TICKS)))
  places.delete(Math.round(note.at * TICKS))
  return places.size + 1
}

// What a note shows: the player's number, else the file's.
export function shownFinger(
  numbers: Numbers,
  bars: Bars,
  note: WrittenNote,
): string | null {
  const key = fingerKey(placeIn(bars, note))
  const own = numbers.find((each) => fingerKey(each) === key)
  if (own === undefined) return note.finger ?? null
  return own.finger === null ? null : `${own.finger}`
}

// With a number put at a note in place of any before, or, for null, with none
// there: the file's is hidden, since the app never changes a file.
export function withFinger(
  numbers: Numbers,
  bars: Bars,
  note: WrittenNote,
  finger: Finger | null,
): FingerNumber[] {
  const place = placeIn(bars, note)
  const key = fingerKey(place)
  const others = numbers.filter((each) => fingerKey(each) !== key)
  if (finger === null && !note.finger) return others
  return tidyPlaces([...others, { ...place, finger }])
}

// What to draw in place of the file's numbers, by note: the player's, or null
// for none. A key in two voices has its number at one of them.
export function fingersToDraw(
  numbers: Numbers,
  { notes, bars }: Pick<WrittenPiece, 'notes' | 'bars'>,
): Map<WrittenNote, Finger | null> {
  const drawn = new Map<WrittenNote, Finger | null>()
  if (numbers.length === 0) return drawn
  const byKey = new Map(numbers.map((each) => [fingerKey(each), each.finger]))
  const main = new Set(fingerNotes(notes))
  for (const note of notes) {
    if (note.kind !== 'note') continue
    const finger = byKey.get(fingerKey(placeIn(bars, note)))
    if (finger === undefined) continue
    drawn.set(note, main.has(note) ? finger : null)
  }
  return drawn
}

export interface Kept {
  kept: number
  of: number
}

export type Page = Pick<WrittenPiece, 'notes' | 'bars'>

// Those whose notes are still there in a new file, where they are in it. `before` is
// the old one, null when it can't be read any more: then its bars are taken to be
// where they were.
export function keepPlaces<T extends Place>(
  places: readonly T[],
  before: Page | null,
  after: Page,
): { place: T; note: WrittenNote }[] {
  const now = notesByBar(after)
  const goesTo =
    before === null || places.length === 0
      ? (bar: number) => bar
      : lineUp(notesByBar(before), now)
  return places.flatMap((each) => {
    const bar = goesTo(each.bar)
    const note = bar === null ? undefined : now[bar]?.get(inBarKey(each))
    if (bar === null || note === undefined) return []
    return [{ place: { ...each, bar }, note }]
  })
}

// The numbers whose notes are still there in a new file.
export function keepFingers(
  numbers: Numbers,
  before: Page | null,
  after: Page,
): { fingers: FingerNumber[] } & Kept {
  const fingers = keepPlaces(numbers, before, after).flatMap(
    ({ place, note }) =>
      // Nothing left to hide.
      place.finger === null && !note.finger ? [] : [place],
  )
  const count = (all: Numbers) =>
    all.filter(({ finger }) => finger !== null).length
  return {
    fingers: tidyPlaces(fingers),
    kept: count(fingers),
    of: count(numbers),
  }
}

// Each bar's notes by what they are known by.
function notesByBar({ notes, bars }: Page): Map<string, WrittenNote>[] {
  const all = bars.map(() => new Map<string, WrittenNote>())
  for (const note of fingerNotes(notes)) {
    all[note.bar]?.set(inBarKey(placeIn(bars, note)), note)
  }
  return all
}

type BarNotes = ReadonlyMap<string, WrittenNote>

// Where each old bar is among the new ones, null for one that is gone: in order,
// and so that as many notes as can be are the same. Bars put in or taken out
// anywhere move the ones behind them along.
function lineUp(
  before: readonly BarNotes[],
  after: readonly BarNotes[],
): (bar: number) => number | null {
  const same = before.map((old) =>
    after.map((now) => {
      let count = 0
      for (const key of old.keys()) if (now.has(key)) count++
      return count
    }),
  )
  // The most notes there can be from an old and a new bar on.
  const best = Array.from({ length: before.length + 1 }, () =>
    new Array<number>(after.length + 1).fill(0),
  )
  const from = (i: number, j: number) => best[i]?.[j] ?? 0
  const both = (i: number, j: number) =>
    (same[i]?.[j] ?? 0) + from(i + 1, j + 1)
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      const row = best[i]
      if (row) row[j] = Math.max(both(i, j), from(i + 1, j), from(i, j + 1))
    }
  }
  const places = new Map<number, number>()
  let [i, j] = [0, 0]
  while (i < before.length && j < after.length) {
    if (both(i, j) === from(i, j)) places.set(i++, j++)
    else if (from(i + 1, j) === from(i, j)) i++
    else j++
  }
  return (bar) => places.get(bar) ?? null
}

// A file that replaces another, and the instrument that is the piano's in each, where
// it is known.
export interface OldFile {
  written: WrittenPiece | null
  part: number | null
}
export interface NewFile {
  written: WrittenPiece
  part: number | null
}

// Whichever instrument of the new file is the piano: the one picked before, or where
// that has to be asked again, the one that keeps the most.
function mostKept<T>(
  before: OldFile,
  after: NewFile,
  none: T,
  keep: (old: Page | null, now: Page) => T,
  count: (kept: T) => number,
): T {
  const pageOf = ({ notes, bars }: WrittenPiece, part: number): Page => ({
    notes: notes.filter((note) => note.part === part),
    bars,
  })
  const old = before.written && pageOf(before.written, before.part ?? 0)
  const parts =
    after.part === null ? after.written.parts.map((_, i) => i) : [after.part]
  const [first, ...others] = parts.map((part) =>
    keep(old, pageOf(after.written, part)),
  )
  return others.reduce(
    (most, each) => (count(each) > count(most) ? each : most),
    first ?? none,
  )
}

export const keepInPart = (
  numbers: Numbers,
  before: OldFile,
  after: NewFile,
): ReturnType<typeof keepFingers> =>
  mostKept(
    before,
    after,
    { fingers: [], kept: 0, of: 0 },
    (old, now) => keepFingers(numbers, old, now),
    ({ kept }) => kept,
  )

export const keepPlacesInPart = <T extends Place>(
  places: readonly T[],
  before: OldFile,
  after: NewFile,
): T[] =>
  mostKept<T[]>(
    before,
    after,
    [],
    (old, now) =>
      tidyPlaces(keepPlaces(places, old, now).map(({ place }) => place)),
    (kept) => kept.length,
  )
