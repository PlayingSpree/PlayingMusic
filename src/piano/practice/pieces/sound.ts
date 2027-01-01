// How a piece sounds as written (PIANO.md §6.9). Pure.

import type { PlayedNote } from '../../../shared/audio/notePlayer'
import type { FollowState } from '../follow'
import type { Hold } from './holds'
import type { PieceSpot } from './spots'
import type { WrittenBar, WrittenNote } from './written'

// For a piece that doesn't say.
export const DEFAULT_TEMPO = 80

// A grace note is short and comes before the beat.
const GRACE_MS = 90
// Places this close, in whole notes, are the same one: thirds don't add up evenly.
const SAME = 1e-6
// Let go just before the next, so a repeated note is heard as two.
const SOUNDING = 0.92

interface Stretch {
  at: number
  ms: number
  whole: number // ms to a whole note
}

// The piece's tempos, each from where it starts.
function stretches(bars: readonly WrittenBar[]): (at: number) => Stretch {
  const known: Stretch[] = []
  let tempo = 0
  for (const bar of bars) {
    for (const from of [bar, ...(bar.tempos ?? [])]) {
      tempo = from.tempo > 0 ? from.tempo : tempo
      const before = known.at(-1)
      known.push({
        at: from.at,
        ms: before ? before.ms + (from.at - before.at) * before.whole : 0,
        whole: (4 * 60_000) / (tempo || DEFAULT_TEMPO),
      })
    }
  }
  return (at) =>
    known.findLast((entry) => entry.at <= at + SAME) ??
    known[0] ?? { at: 0, ms: 0, whole: 0 }
}

// When a moment of the page comes, in ms from the start, at the written tempo of
// that place. What is held takes its time once more, but for the holds that wait for
// the player: nobody knows how long those are.
export function pieceClock(
  bars: readonly WrittenBar[],
  holds: readonly Hold[] = [],
): (at: number) => number {
  const find = stretches(bars)
  const clock = (at: number) => {
    const from = find(at)
    return from.ms + (at - from.at) * from.whole
  }
  const fixed = holds
    .filter(({ waits }) => !waits)
    .map(({ since, at }) => ({ at, more: clock(at) - clock(since) }))
  return (at) =>
    fixed.reduce(
      (ms, hold) => (at > hold.at - SAME ? ms + hold.more : ms),
      clock(at),
    )
}

// How long a whole note lasts there, in ms.
export const wholeNoteMs = (bars: readonly WrittenBar[], at: number): number =>
  stretches(bars)(at).whole

// These notes, with the first at `from`. A trill is its plain note. Those held
// through a fermata ring for twice as long, whoever it waits for.
export function pieceSound(
  notes: readonly WrittenNote[],
  bars: readonly WrittenBar[],
  from = 0,
  holds: readonly Hold[] = [],
): PlayedNote[] {
  const clock = pieceClock(bars, holds)
  const rings = pieceClock(
    bars,
    holds.map((hold) => ({ ...hold, waits: false })),
  )
  const start = clock(from)
  // A grace note goes with its note, which waits.
  const waitsAt = (at: number) =>
    holds.some(
      ({ waits, next }) => waits && next !== null && Math.abs(next - at) < SAME,
    )
  const graces = new Map<number, number>() // how many are still to come, by when
  for (const { kind, at } of notes) {
    if (kind === 'grace') graces.set(at, (graces.get(at) ?? 0) + 1)
  }
  return notes
    .flatMap(({ kind, midi, at, length }): PlayedNote[] => {
      const atMs = clock(at) - start
      if (kind === 'tied') return []
      if (kind === 'note') {
        const durationMs = (rings(at + length) - rings(at)) * SOUNDING
        return [{ midi, atMs, durationMs }]
      }
      const left = graces.get(at) ?? 1
      graces.set(at, left - 1)
      return [
        {
          midi,
          atMs: Math.max(0, atMs - (waitsAt(at) ? 0 : left * GRACE_MS)),
          durationMs: GRACE_MS,
        },
      ]
    })
    .toSorted((a, b) => a.atMs - b.atMs)
}

// The app's part goes at the player's pace, not the written one: a left hand at
// full tempo under a right hand at half of it would run off and wait at every
// note. That is read out of the last few notes that went right.
const PACE_NOTES = 4
const SLOWEST = 0.25
const FASTEST = 1.5

// How fast the player goes, 1 being as written; `before` until enough is known.
export function playerSpeed(
  spots: readonly PieceSpot[],
  { played }: Pick<FollowState, 'played'>,
  bars: readonly WrittenBar[],
  before = 1,
): number {
  const clock = pieceClock(bars)
  const speeds: number[] = []
  for (let i = played.length - 1; i > 0 && speeds.length < PACE_NOTES; i--) {
    const [from, to] = [spots[i - 1], spots[i]]
    const [start, end] = [played[i - 1], played[i]]
    if (!from || !to || !start || !end || end.slips > 0) continue
    const took = end.startedAt - start.startedAt
    if (took > 0) speeds.push((clock(to.at) - clock(from.at)) / took)
  }
  // The middle one, so a single wait to think isn't a tempo.
  const middle = speeds.toSorted((a, b) => a - b)[speeds.length >> 1]
  if (middle === undefined) return before
  return Math.min(FASTEST, Math.max(SLOWEST, middle))
}

export function atSpeed(
  sound: readonly PlayedNote[],
  speed: number,
  afterMs = 0,
): PlayedNote[] {
  return sound.map(({ midi, atMs, durationMs }) => ({
    midi,
    atMs: afterMs + atMs / speed,
    durationMs: durationMs / speed,
  }))
}
