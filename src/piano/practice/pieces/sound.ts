// How a piece sounds as written (PIANO.md §6.9). Pure.

import type { PlayedNote } from '../../../shared/audio/notePlayer'
import type { WrittenBar, WrittenNote } from './written'

// For a piece that doesn't say.
export const DEFAULT_TEMPO = 80

// A grace note is short and comes before the beat.
const GRACE_MS = 90
// Let go just before the next, so a repeated note is heard as two.
const SOUNDING = 0.92

// When a moment of the page comes, in ms from the start, at the written tempo
// of each bar.
export function pieceClock(
  bars: readonly WrittenBar[],
): (at: number) => number {
  const known: { at: number; ms: number; whole: number }[] = []
  let tempo = 0
  for (const bar of bars) {
    tempo = bar.tempo > 0 ? bar.tempo : tempo
    const before = known.at(-1)
    known.push({
      at: bar.at,
      ms: before ? before.ms + (bar.at - before.at) * before.whole : 0,
      whole: (4 * 60_000) / (tempo || DEFAULT_TEMPO),
    })
  }
  return (at) => {
    const bar = known.findLast((entry) => entry.at <= at) ?? known[0]
    return bar === undefined ? 0 : bar.ms + (at - bar.at) * bar.whole
  }
}

// These notes, with the first at `from`. A trill is its plain note.
export function pieceSound(
  notes: readonly WrittenNote[],
  bars: readonly WrittenBar[],
  from = 0,
): PlayedNote[] {
  const clock = pieceClock(bars)
  const start = clock(from)
  const graces = new Map<number, number>() // how many are still to come, by when
  for (const { kind, at } of notes) {
    if (kind === 'grace') graces.set(at, (graces.get(at) ?? 0) + 1)
  }
  return notes
    .flatMap(({ kind, midi, at, length }): PlayedNote[] => {
      const atMs = clock(at) - start
      if (kind === 'tied') return []
      if (kind === 'note') {
        const durationMs = (clock(at + length) - start - atMs) * SOUNDING
        return [{ midi, atMs, durationMs }]
      }
      const left = graces.get(at) ?? 1
      graces.set(at, left - 1)
      return [
        {
          midi,
          atMs: Math.max(0, atMs - left * GRACE_MS),
          durationMs: GRACE_MS,
        },
      ]
    })
    .toSorted((a, b) => a.atMs - b.atMs)
}
