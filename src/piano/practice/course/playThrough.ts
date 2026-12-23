import type { PitchClass, TuneNote } from '../../theory'
import type { CourseChord } from './chords'
import { heldBack, type HeldBack } from './heldBack'
import type { Slip } from './judge'
import { getRhythm, type RhythmId } from './patterns'
import { BarRun, layBars, pickup, type LaidBar } from './run'
import { msPerCount, startTempo, TARGET_TEMPO, TEMPO_STEP } from './tempos'

// Play: a whole progression in a rhythm, counted in once and then never
// stopping (PIANO.md §6.11). A slipped bar costs that bar alone.

export const CLEAN_SHARE = 0.9
// Fewer clean bars than this, and the next one is slower.
export const SHAKY_SHARE = 0.5
// This many slipped bars in a row, and it isn't known by heart after all.
export const BAD_FOR_GRID = 2

// Let go a little before the next note, so that a repeated one is heard as two.
const TUNE_HELD_SHARE = 0.95

export interface PlayScore {
  clean: number
  bars: number // that had something to play
  beatsPerMinute: number
}

export const isClean = ({ clean, bars }: PlayScore): boolean =>
  bars > 0 && clean >= CLEAN_SHARE * bars

// Whether it counts toward solid.
export const isUpToSpeed = (score: PlayScore, rhythm: RhythmId): boolean =>
  isClean(score) && score.beatsPerMinute >= TARGET_TEMPO[rhythm]

// The tempo to play it at next: up after a clean one, down after a shaky one. In
// a review it goes half the way up: a rhythm that was learned long ago finds its
// tempo in a few plays instead of ten.
export function nextTempo(
  score: PlayScore,
  rhythm: RhythmId,
  { review = false } = {},
): number {
  const { clean, bars, beatsPerMinute } = score
  if (isClean(score)) {
    const target = TARGET_TEMPO[rhythm]
    const half = (target - beatsPerMinute) / 2 / TEMPO_STEP
    const steps = review ? Math.max(1, Math.round(half)) : 1
    return Math.min(target, beatsPerMinute + steps * TEMPO_STEP)
  }
  return clean < SHAKY_SHARE * bars
    ? Math.max(startTempo(rhythm), beatsPerMinute - TEMPO_STEP)
    : beatsPerMinute
}

export class PlayThrough {
  readonly run: BarRun
  // Per bar of the chart; null until it is over, or with nothing to play in it.
  readonly results: (boolean | null)[]
  // Whether a key was played at all.
  touched = false
  private readonly laid: readonly LaidBar[]
  private readonly slips: (readonly Slip[])[]
  private readonly counts: number
  private readonly beatsPerMinute: number
  private judged = 0
  private bad = 0
  private lost = false

  constructor(
    rhythmId: RhythmId,
    bars: readonly (readonly CourseChord[])[],
    beatsPerMinute: number,
    startAt: number,
    tune: readonly TuneNote[] = [],
    tuneNotes?: ReadonlySet<PitchClass>,
  ) {
    const rhythm = getRhythm(rhythmId)
    const { meter } = rhythm
    this.counts = meter.counts
    this.beatsPerMinute = beatsPerMinute
    this.results = bars.map(() => null)
    this.slips = bars.map(() => [])
    this.laid = layBars(rhythm, bars, tuneNotes)
    this.run = new BarRun(startAt)
    // What leads into the first bar is shown the way in, and costs nothing.
    this.run.add({
      meter,
      beatsPerMinute,
      part: 'both',
      chords: [],
      notes: pickup(rhythm, bars),
    })
    for (const laid of this.laid) {
      this.run.add({ ...laid, meter, beatsPerMinute, part: 'both' })
    }
    const countMs = msPerCount(meter, beatsPerMinute)
    // Its pickup falls in the bar that counts in.
    const from = startAt + meter.counts * countMs
    this.run.addSounds(
      tune.map(({ start, length, midi }) => ({
        kind: 'note',
        at: from + start * countMs,
        midi,
        lengthMs: length * countMs * TUNE_HELD_SHARE,
        tune: true,
      })),
    )
  }

  press(note: number, at: number): void {
    this.touched = true
    this.run.press(note, at)
  }

  advance(now: number): void {
    for (const { bar, asks, both, slips } of this.run.verdicts(now)) {
      this.judged++
      // One left to a tune has only a wrong key to count.
      if (bar === 0 || (!asks && both)) continue
      this.results[bar - 1] = both
      this.slips[bar - 1] = slips
      this.bad = both ? 0 : this.bad + 1
      if (this.bad >= BAD_FOR_GRID) this.lost = true
    }
  }

  // Slipped badly enough to need the beat grid, from there to the end.
  get needsGrid(): boolean {
    return this.lost
  }

  // The change of chords that went worst; null when none slipped.
  get heldBack(): HeldBack | null {
    return heldBack(this.counts, this.laid, this.slips)
  }

  get isOver(): boolean {
    return this.judged === this.run.bars.length
  }

  get score(): PlayScore {
    const played = this.results.filter((clean) => clean !== null)
    return {
      clean: played.filter(Boolean).length,
      bars: played.length,
      beatsPerMinute: this.beatsPerMinute,
    }
  }
}
