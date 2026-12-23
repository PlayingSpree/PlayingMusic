import { pitchClass } from '../theory'

// Which keys the on-screen keyboard draws (PIANO.md §7.3): C3 to C6, or more
// where the notes need it.
const LOW = 48 // C3
const HIGH = 84 // C6

const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11])
// White pitch classes that have a black key a semitone above (C D F G A).
export const HAS_SHARP = new Set([0, 2, 5, 7, 9])

export interface Range {
  low: number
  high: number
}

const DEFAULT_RANGE: Range = { low: LOW, high: HIGH }

export function whiteKeys({ low, high }: Range): number[] {
  const keys: number[] = []
  for (let midi = low; midi <= high; midi++) {
    if (WHITE_PCS.has(pitchClass(midi))) keys.push(midi)
  }
  return keys
}

// A run never folds — folding would scramble the very order being drilled
// (§7.3) — so the drawn range widens to hold every note of it, out to whole
// octaves (C to C) so the keyboard still reads as one.
export function rangeFor(run: readonly number[] | null): Range {
  if (run === null || run.length === 0) return DEFAULT_RANGE
  const min = Math.min(...run)
  const max = Math.max(...run)
  const low = Math.min(LOW, min - pitchClass(min))
  const high = Math.max(HIGH, max + ((12 - pitchClass(max)) % 12))
  return { low, high }
}

export const NO_NOTES: ReadonlySet<number> = new Set()
