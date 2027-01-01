// Which notes go wrong again and again (PIANO.md §6.9). Where a bar's mark says that
// something there did, this is kept for each note, known by its place as a finger
// number is. Pure.

import type { FollowState } from '../follow'
import type { BeatState } from '../beat'
import { fingerKey, placeIn, tidyPlaces, type Place } from './fingers'
import { beatGone, CLEAN_PASSES, type Playing } from './marks'
import type { PlayedPiece } from './repeats'
import { nearestWritten, type PieceSpot } from './spots'
import type { WrittenBar, WrittenNote } from './written'

// From this many slips on a note is shown, and from this many on as one of the worst.
export const TROUBLE_SLIPS = 3
export const WORST_SLIPS = 6

// Only notes with slips have one.
export interface TroubleNote extends Place {
  slips: number
  clean: number // times in a row it went right since the last slip
}

// What a pass has done to one note, as it was played or as its page has it.
export interface NotePass {
  note: WrittenNote
  slipped: boolean
}

// A wrong key is a slip of the written note nearest to it.
function spotPasses(
  spot: PieceSpot,
  missing: readonly number[],
  wrong: readonly number[],
): NotePass[] {
  const meant = new Set([
    ...missing,
    ...wrong.flatMap((key) => nearestWritten(key, spot)?.midi ?? []),
  ])
  return spot.notes.map((note) => ({ note, slipped: meant.has(note.midi) }))
}

// Waiting: every note up to the band, and those at it that have gone wrong so far.
export function notePasses(
  spots: readonly PieceSpot[],
  { position, played, wrong }: FollowState,
): NotePass[] {
  return spots.slice(0, position + 1).flatMap((spot, i) => {
    if (i < position) return spotPasses(spot, [], played[i]?.wrong ?? [])
    return spotPasses(spot, [], wrong).filter(({ slipped }) => slipped)
  })
}

// In time: every note that was hit or has gone by.
export function beatNotePasses(
  spots: readonly PieceSpot[],
  follow: Pick<BeatState, 'hit' | 'missed' | 'missing'>,
  playing: Playing & { over: boolean },
  wrongKeys: (spot: number) => readonly number[],
): NotePass[] {
  const gone = beatGone(spots, follow, playing)
  return spots.flatMap((spot, i) => {
    const missing = gone(i) ? (follow.missing.get(i) ?? []) : []
    const passes = spotPasses(spot, missing, wrongKeys(i))
    return follow.hit.has(i) || gone(i)
      ? passes
      : passes.filter(({ slipped }) => slipped)
  })
}

// The notes in trouble after a pass, from those `before` it: worked out anew each
// time, as the marks are. `saved` are those by now, which another window may have
// added to. A note that comes twice in a pass, in a repeated bar or in two voices, is
// one: right only if it was each time, and wrong once however often it went wrong.
export function afterNotes(
  before: readonly TroubleNote[],
  passes: readonly NotePass[],
  bars: readonly WrittenBar[], // as written
  saved: readonly TroubleNote[] = before,
): TroubleNote[] {
  const played = new Map<string, { place: Place; slipped: boolean }>()
  for (const { note, slipped } of passes) {
    const place = placeIn(bars, note.page ?? note)
    const key = fingerKey(place)
    const before = played.get(key)?.slipped ?? false
    played.set(key, { place, slipped: before || slipped })
  }
  const began = new Map(before.map((each) => [fingerKey(each), each]))
  const after = new Map(saved.map((each) => [fingerKey(each), each]))
  for (const [key, { place, slipped }] of played) {
    const was = began.get(key)
    if (slipped) {
      after.set(key, { ...place, slips: (was?.slips ?? 0) + 1, clean: 0 })
    } else if (was !== undefined && was.clean + 1 < CLEAN_PASSES) {
      after.set(key, { ...was, clean: was.clean + 1 })
    } else after.delete(key)
  }
  return tidyPlaces([...after.values()])
}

// The tied notes of the page that are played all the same: with the repeats played
// out, one tied over the start of a repeat is struck the second time.
export const struckTies = ({
  notes,
}: Pick<PlayedPiece, 'notes'>): Set<WrittenNote> =>
  new Set(
    notes.flatMap(({ kind, page }) =>
      kind === 'note' && page?.kind === 'tied' ? [page] : [],
    ),
  )

// The notes to show on the page, each with whether it is one of the worst. A key
// written in two voices is one note, shown once, and one only tied over none,
// unless it is `struck`.
export function troubleToShow(
  trouble: readonly TroubleNote[],
  { notes, bars }: Pick<PlayedPiece, 'notes' | 'bars'>,
  struck: ReadonlySet<WrittenNote> = new Set(),
): { note: WrittenNote; worst: boolean }[] {
  const often = new Map(
    trouble
      .filter(({ slips }) => slips >= TROUBLE_SLIPS)
      .map((each) => [fingerKey(each), each.slips]),
  )
  return notes.flatMap((note) => {
    if (note.kind !== 'note' && !struck.has(note)) return []
    const key = fingerKey(placeIn(bars, note))
    const slips = often.get(key)
    if (slips === undefined) return []
    often.delete(key)
    return [{ note, worst: slips >= WORST_SLIPS }]
  })
}
