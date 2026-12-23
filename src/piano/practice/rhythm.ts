// Rhythm read against the player's own pulse (PIANO.md §6.8). There is no
// metronome, so the pulse has to come out of the playing: how long each beat
// took, judged by the notes around it. Slow and steady is in rhythm; only uneven
// playing isn't.
//
// Judged by when notes start, never by when they are let go.

import { QUARTER } from '../theory'

export interface TimedSpot {
  at: number // ticks from the start
  startedAt: number // ms
  slipped: boolean
  // The slip came after the spot had started to sound.
  broken?: boolean
}

// Too short, too long or a stop against the player's own pulse; early or late
// against a beat.
export type RhythmFaultKind = 'short' | 'long' | 'stop' | 'early' | 'late'

export interface RhythmFault {
  spot: number // the one that was held too short or too long
  kind: RhythmFaultKind
  ms: number // how long it lasted, or how far off the beat it was
  playedTicks: number // how long it lasted, at the player's pulse
  writtenTicks: number
}

export interface RhythmReading {
  judged: readonly number[] // the spots whose length could be told
  faults: readonly RhythmFault[]
}

// How much shorter or longer than written still passes. A dotted note played
// plain is two thirds of its length, and a plain one dotted is one and a half:
// both are just outside. Hesitating is forgiven a little more than rushing.
const SHORTEST = 0.7
const LONGEST = 1.45
// Nor is anything a slip that is only this far out, however short the note: a
// fifth of a quarter note, or what hands wobble by at any speed.
const SLACK_TICKS = QUARTER / 5
const SLACK_MS = 120
// A stop rather than a long note.
const STOP_RATIO = 2.5
const STOP_MS = 1500
// How many notes on each side the pulse is read from: enough to outvote a few
// slips, few enough to follow a tempo that drifts.
const REACH = 6

interface Gap {
  spot: number
  ticks: number
  ms: number
}

export function readRhythm(spots: readonly TimedSpot[]): RhythmReading {
  const gaps: Gap[] = []
  for (let i = 0; i + 1 < spots.length; i++) {
    const from = spots[i]
    const to = spots[i + 1]
    // Finding the right key after a wrong one takes time, and the wrong key is
    // already a mistake: that time is before its spot, or inside a chord.
    if (from === undefined || to === undefined) continue
    if (to.slipped || from.broken) continue
    gaps.push({
      spot: i,
      ticks: to.at - from.at,
      ms: to.startedAt - from.startedAt,
    })
  }
  const faults = gaps.flatMap((gap, i): RhythmFault[] => {
    const pulse = medianPulse(gaps.slice(Math.max(0, i - REACH), i + REACH + 1))
    const written = pulse * gap.ticks
    const ratio = gap.ms / written
    const slack = Math.max(SLACK_MS, SLACK_TICKS * pulse)
    if (Math.abs(gap.ms - written) <= slack) return []
    if (ratio >= SHORTEST && ratio <= LONGEST) return []
    const kind =
      ratio < 1
        ? 'short'
        : ratio >= STOP_RATIO && gap.ms - written >= STOP_MS
          ? 'stop'
          : 'long'
    return [
      {
        spot: gap.spot,
        kind,
        ms: gap.ms,
        playedTicks: gap.ms / pulse,
        writtenTicks: gap.ticks,
      },
    ]
  })
  return { judged: gaps.map(({ spot }) => spot), faults }
}

// Ms per tick, as most of the music has it: the median weighted by length, so
// one long stop can't move it and quick notes don't outvote the beat.
function medianPulse(gaps: readonly Gap[]): number {
  const paces = gaps
    .map(({ ms, ticks }) => ({ pace: ms / ticks, ticks }))
    .sort((a, b) => a.pace - b.pace)
  const half = paces.reduce((sum, { ticks }) => sum + ticks, 0) / 2
  let passed = 0
  for (const { pace, ticks } of paces) {
    passed += ticks
    if (passed >= half) return Math.max(pace, Number.EPSILON)
  }
  return 1
}
