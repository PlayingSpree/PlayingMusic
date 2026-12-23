import type { Meter } from '../../theory'
import { getRhythm, type RhythmId } from './patterns'

// Beats a minute each rhythm is worked up to: a comfortable speed for the kind of
// song it carries, not a performance. Meant to be tuned by playing.
//
// In 6/8 and 12/8 a beat is three counts, as such music is felt, so 60 there is
// three counts a second.
export const TARGET_TEMPO: Record<RhythmId, number> = {
  'left-note-right-chord': 100,
  'straight-beat': 90,
  'straight-beat-held': 90,
  'straight-beat-eighths': 90,
  'half-beat-bounce': 76,
  'oom-pah': 112,
  'oom-pah-2': 112,
  'oom-pah-pah': 120,
  'six-eight-split': 60,
  'six-eight-split-light': 60,
  'split-chord': 76,
  'left-note-split-chord': 80,
  'left-note-split-chord-slow': 100,
  'country-shuffle': 80,
  'country-straight': 90,
  'country-three-four': 112,
  twist: 112,
  'static-broken-chord': 66,
  'static-broken-chord-1-5-1': 66,
  'three-beat-bounce': 96,
  'three-beat-bounce-light': 96,
  'three-beat-bounce-slow': 76,
  'bossa-nova-bounce': 100,
  'twist-2': 96,
  reggae: 72,
  'reggae-half': 144,
  'reggae-double': 66,
  'reggae-double-half': 132,
  'more-six-eight': 56,
  'more-six-eight-2': 56,
  'more-six-eight-3': 50,
  'more-six-eight-4': 50,
  'more-six-eight-5': 56,
  'broken-chord-ballad': 84,
  '1-5-123': 76,
  '1-5-123-5-1': 50,
  '1-5-1-3-5': 76,
  'broken-chord-two-octaves': 50,
  'broken-chord-four-octaves': 50,
  '1-5-123-six-eight': 50,
  'left-hand-split': 92,
  'left-hand-1-5-123': 80,
  'left-hand-split-held': 92,
  'improvising-1-5-123': 72,
  '1-5-123-three-four': 84,
  'triad-blues': 112,
  'triad-blues-alternate': 112,
  'straight-eight-boogie': 120,
  'straight-eight-boogie-eighths': 112,
  'extended-boogie': 120,
  'extended-boogie-eighths': 112,
  'blueberry-hill': 72,
  'boogie-shuffle': 72,
  'blues-brothers': 112,
}

export function countsPerBeat(meter: Meter): number {
  return meter.unit === 8 ? 3 : 1
}

// Where every rhythm starts, or at its target where that is slower. Slower in
// 6/8 and 12/8, where 60 would already be three notes a second.
export const START_TEMPO = 60
export const START_TEMPO_THREES = 40
export const TEMPO_STEP = 5
export const MAX_TEMPO = Math.max(...Object.values(TARGET_TEMPO))

export function startTempo(id: RhythmId): number {
  const slowest =
    countsPerBeat(getRhythm(id).meter) === 3 ? START_TEMPO_THREES : START_TEMPO
  return Math.min(slowest, TARGET_TEMPO[id])
}

export function msPerCount(meter: Meter, beatsPerMinute: number): number {
  return 60_000 / beatsPerMinute / countsPerBeat(meter)
}
